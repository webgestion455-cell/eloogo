import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Wallet, ArrowUpRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLiveMessageWallet, createLiveMessageCheckout, getPendingQosPayLivePurchase, checkQosPayLivePurchaseStatus } from "@/lib/live-messages.functions";
import { getQosPaySubscriptionOperators, paymentsConfigured } from "@/lib/payments.functions";
import { normalizePaymentCountry } from "@/lib/payment-routing";

export const Route = createFileRoute("/_authenticated/app/$slug/live-messages")({
 head: () => ({meta:[{title:"Messages & crédits — ElooGo Live"},{name:"description",content:"Consommation et achat de messages ElooGo Live."}]}),
 component: LiveMessageWalletPage,
});
function LiveMessageWalletPage(){
 const {tenant,can}=useTenant();
 const qc=useQueryClient();
 const [quantity,setQuantity]=useState("100");
 const [busy,setBusy]=useState(false);
 const [qosOperator,setQosOperator]=useState("");
 const [qosPhone,setQosPhone]=useState("");
 const [qosReference,setQosReference]=useState<string|null>(null);
 const [qosStatus,setQosStatus]=useState<"pending"|"failed"|"review_required">("pending");
 const [restoreDone,setRestoreDone]=useState(false);
 const qosRequest=useRef<{signature:string;id:string}|null>(null);
 const load=useServerFn(getLiveMessageWallet);
 const checkout=useServerFn(createLiveMessageCheckout);
 const configFn=useServerFn(paymentsConfigured);
 const operatorsFn=useServerFn(getQosPaySubscriptionOperators);
 const restoreFn=useServerFn(getPendingQosPayLivePurchase);
 const checkFn=useServerFn(checkQosPayLivePurchaseStatus);
 const isBenin=normalizePaymentCountry(String(tenant.country??""))==="BJ";
 const query=useQuery({queryKey:["live-message-wallet",tenant.id],queryFn:()=>load({data:{tenantId:tenant.id}})});
 const config=useQuery({queryKey:["payment-config-live"],queryFn:()=>configFn(),staleTime:30_000});
 const operators=useQuery({queryKey:["qospay-live-operators",tenant.id],queryFn:()=>operatorsFn({data:{tenantId:tenant.id}}),enabled:isBenin&&Boolean(config.data?.qospay)});
 const count=Math.max(1,Math.min(1000000,Math.floor(Number(quantity)||1)));
 const unitPrice=query.data?.pricing.unit_price_fcfa??25;
 const total=count*unitPrice;

 useEffect(()=>{
  if(!isBenin||qosReference){setRestoreDone(true);return;}
  let active=true;
  void restoreFn({data:{tenantId:tenant.id}}).then((pending)=>{
   if(!active||!pending)return;
   setQosReference(pending.transRef);setQosStatus(pending.status);
  }).catch((error)=>console.warn("QOSPAY Live purchase restore deferred",error instanceof Error?error.name:"unknown"))
   .finally(()=>{if(active)setRestoreDone(true);});
  return()=>{active=false;};
 },[tenant.id,isBenin,qosReference]);

 useEffect(()=>{
  if(!qosReference||qosStatus!=="pending")return;
  let cancelled=false;let timer:number|undefined;let attempt=0;
  const schedule=()=>{const delays=[5000,15000,30000,60000];const delay=delays[Math.min(attempt,3)]!;attempt++;timer=window.setTimeout(()=>{void poll();},delay+Math.floor(Math.random()*1200));};
  const poll=async()=>{
   if(cancelled)return;
   try{
    const result=await checkFn({data:{tenantId:tenant.id,transRef:qosReference}});
    if(cancelled)return;
    if(result.status==="paid"){
     toast.success("Paiement confirmé. Vos crédits ElooGo Live sont disponibles.");
     await qc.invalidateQueries({queryKey:["live-message-wallet",tenant.id]});
     setQosReference(null);setQosStatus("pending");qosRequest.current=null;return;
    }
    if(result.status==="failed"){
     setQosStatus("failed");qosRequest.current=null;
     await qc.invalidateQueries({queryKey:["live-message-wallet",tenant.id]});
     toast.error("Le paiement QosPay a échoué. Aucun crédit n'a été ajouté.");return;
    }
    if(result.status==="review_required"){
     setQosStatus("review_required");
     toast.warning("La transaction QosPay nécessite une vérification. Ne relancez pas le paiement.");return;
    }
   }catch(error){console.warn("QOSPAY Live status reconciliation deferred",error instanceof Error?error.name:"unknown");}
   if(!cancelled)schedule();
  };
  schedule();
  return()=>{cancelled=true;if(timer!==undefined)window.clearTimeout(timer);};
 },[qosReference,qosStatus,tenant.id]);

 if(tenant.sector!=="live_chat"||!can("billing.manage")) return <Forbidden/>;
 async function buy(){
  if (typeof window !== "undefined") {
   window.location.assign(`/app/${tenant.slug}/payment?purpose=live_credits&quantity=${encodeURIComponent(quantity)}`);
   return;
  }
  if(isBenin&&!restoreDone){toast.info("Vérification de vos éventuels paiements en cours…");return;}
  if(qosReference&&qosStatus!=="failed"){toast.info("Une demande QosPay est encore en cours ou nécessite une vérification. N'effectuez pas un second paiement.");return;}
  setBusy(true);
  try{
   if(isBenin && config.data?.qospay){
    if(!qosOperator||!qosPhone.trim()){toast.error("Sélectionnez votre opérateur et saisissez le numéro Mobile Money.");return;}
    const signature=JSON.stringify([tenant.id,count,qosOperator,qosPhone.replace(/\D/g,"")]);
    if(!qosRequest.current||qosRequest.current.signature!==signature)qosRequest.current={signature,id:crypto.randomUUID()};
    const result=await checkout({data:{tenantId:tenant.id,quantity:count,provider:"qospay",operatorId:qosOperator,msisdn:qosPhone,idempotencyKey:qosRequest.current.id}});
    if(result.status==="pending"){
     setQosReference(result.transRef);setQosStatus("pending");
     toast.info("Demande envoyée. Confirmez le débit sur votre téléphone ; ElooGo vérifie automatiquement le statut.");
    }else if(result.status==="paid"){
     toast.success("Ce paiement a déjà été confirmé.");await qc.invalidateQueries({queryKey:["live-message-wallet",tenant.id]});
    }else if(result.status==="failed"){setQosStatus("failed");qosRequest.current=null;toast.error("Cette tentative QosPay a échoué. Vous pouvez en démarrer une nouvelle.");}
    else if(result.status==="review_required"){setQosReference(result.transRef);setQosStatus("review_required");toast.warning("Cette transaction doit être vérifiée par le support avant toute nouvelle tentative.");}
    else toast.error("QosPay n'est pas configuré pour ce compte.");
   }else{
    if(!config.data?.fedapay){toast.error("Aucun moyen de paiement n'est actuellement disponible pour cet espace.");return;}
    const result=await checkout({data:{tenantId:tenant.id,quantity:count,provider:"fedapay"}});
    if(result.status==="not_configured"){toast.error("Le paiement Mobile Money n’est pas configuré sur cette plateforme.");return;}
    if(result.status==="redirect")window.location.assign(result.url);
   }
  }catch(e){
   const detail=e instanceof Error?e.message:"";
   if(detail.includes("payment_provider_timeout")){
    toast.error("FedaPay met trop de temps à répondre. Vérifiez votre historique avant de relancer l’achat : si la transaction a été créée, vos crédits seront ajoutés après confirmation.");
   }else if(detail.includes("payment_provider_error")){
    toast.error("FedaPay n’a pas pu préparer le paiement. Aucun crédit n’a été débité par ElooGo ; vérifiez votre historique avant de réessayer.");
   }else{
    toast.error(detail||"Impossible d’initialiser le paiement.");
   }
  }
  finally{setBusy(false);}
 }
 const wallet=query.data?.wallet;
 return <div className="space-y-6">
  <PageHeader title="Messages & crédits" description="Suivez votre quota gratuit et achetez des messages supplémentaires."/>
  <div className="grid gap-4 sm:grid-cols-3">
   <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Messages gratuits envoyés</p><p className="mt-2 text-3xl font-semibold">{wallet?.free_sent_used??0}<span className="text-base text-muted-foreground"> / {query.data?.pricing.free_sent_quota??5}</span></p></div>
   <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Messages gratuits reçus</p><p className="mt-2 text-3xl font-semibold">{wallet?.free_received_used??0}<span className="text-base text-muted-foreground"> / {query.data?.pricing.free_received_quota??5}</span></p></div>
   <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Crédits disponibles</p><p className="mt-2 text-3xl font-semibold">{wallet?.paid_message_balance??0}</p></div>
  </div>
  <section className="rounded-xl border p-5 sm:p-6 space-y-4">
   <div className="flex items-center gap-3"><div className="rounded-lg bg-primary/10 p-3"><Wallet className="h-5 w-5"/></div><div><h2 className="font-semibold">Acheter des messages</h2><p className="text-sm text-muted-foreground">{unitPrice.toLocaleString("fr-FR")} FCFA par message prépayé, sans abonnement supplémentaire.</p></div></div>
   <label className="block text-sm font-medium" htmlFor="live-message-quantity">Nombre de messages</label>
   <Input id="live-message-quantity" type="number" min="1" max="1000000" value={quantity} onChange={e=>setQuantity(e.target.value)} />
   {isBenin&&<div className="hidden space-y-3 rounded-xl border bg-muted/20 p-4">
    <p className="text-sm font-semibold">{config.data?.qospay ? "Paiement Mobile Money par QosPay" : "Paiement Mobile Money par FedaPay"}</p>
    {!config.data?.qospay?<p className="text-sm text-muted-foreground">{config.data?.fedapay ? "FedaPay est proposé pour régler cet achat. Vous serez redirigé vers son espace de paiement sécurisé." : "Aucun prestataire n'est actuellement disponible. Réessayez ultérieurement."}</p>:<>
     <label className="block space-y-1 text-sm"><span className="font-medium">Opérateur Mobile Money</span>
      <select className="h-10 w-full rounded-md border bg-background px-3" value={qosOperator} onChange={e=>setQosOperator(e.target.value)}>
       <option value="">Choisir un opérateur</option>{(operators.data?.operators??[]).map((item)=> <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
     </label>
     <label className="block space-y-1 text-sm"><span className="font-medium">Numéro Mobile Money</span><Input value={qosPhone} onChange={e=>setQosPhone(e.target.value)} placeholder="01XXXXXXXX" inputMode="tel"/></label>
     <p className="text-xs text-muted-foreground">Le numéro est converti automatiquement au format international du Bénin. Aucun e-mail n'est exigé par ce parcours.</p>
    </>}
   </div>}
   <div className="rounded-lg bg-muted/50 p-4 flex items-center justify-between gap-3"><div><p className="text-sm text-muted-foreground">Montant estimé</p><p className="text-2xl font-bold">{total.toLocaleString("fr-FR")} FCFA</p></div><p className="text-sm text-muted-foreground">{count.toLocaleString("fr-FR")} × {unitPrice.toLocaleString("fr-FR")} FCFA</p></div>
   {qosReference&&<div className="rounded-lg border p-3 text-sm">
    <p className="font-medium">{qosStatus==="failed"?"Paiement échoué":qosStatus==="review_required"?"Vérification complémentaire requise":"Paiement QosPay en attente"}</p>
    <p className="mt-1 text-xs text-muted-foreground">Référence : {qosReference}</p>
    <p className="mt-1 text-xs text-muted-foreground">{qosStatus==="failed"?"Vous pouvez effectuer une nouvelle tentative.":qosStatus==="review_required"?"Ne relancez pas ce paiement ; contactez le support ElooGo.":"Ne relancez pas un second paiement. Le statut est vérifié automatiquement."}</p>
   </div>}
   <Button onClick={buy} disabled={busy||query.isLoading||config.isLoading||!Number.isInteger(Number(quantity))||Number(quantity)<1||Number(quantity)>1000000} className="w-full sm:w-auto">{busy?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<ArrowUpRight className="mr-2 h-4 w-4"/>}Acheter des crédits</Button>
   <p className="text-xs text-muted-foreground">Les crédits sont ajoutés uniquement après confirmation du paiement par le prestataire. Une simple demande acceptée ou en attente ne crédite jamais le portefeuille.</p>
  </section>
  <section className="rounded-xl border p-5">
   <h2 className="font-semibold mb-3">Historique des achats</h2>
   {query.isLoading?<p className="text-sm text-muted-foreground">Chargement…</p>:query.isError?<p className="text-sm text-destructive">Impossible de charger l’historique. Actualisez la page.</p>:!query.data?.purchases.length?<div className="py-6 text-center text-sm text-muted-foreground"><MessageCircle className="mx-auto mb-2 h-6 w-6"/>Aucun achat pour le moment.</div>:<div className="divide-y">{query.data.purchases.map((p:any)=><div key={p.id} className="flex items-center justify-between gap-3 py-3"><div><p className="font-medium">{p.message_quantity.toLocaleString("fr-FR")} messages</p><p className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleString("fr-FR")}</p></div><div className="text-right"><p className="font-semibold">{Number(p.total_fcfa).toLocaleString("fr-FR")} FCFA</p><p className="text-xs text-muted-foreground">{p.status==="paid"?"Payé":p.status==="pending"?"En attente":p.status==="failed"?"Échoué":"Annulé"}</p></div></div>)}</div>}
  </section>
 </div>;
}
