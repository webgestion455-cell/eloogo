import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Wallet, ArrowUpRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLiveMessageWallet, createLiveMessageCheckout } from "@/lib/live-messages.functions";
import { getQosPayOperators, paymentsConfigured } from "@/lib/payments.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/live-messages")({
 head: () => ({meta:[{title:"Messages & crédits — ElooGo Live"},{name:"description",content:"Consommation et achat de messages ElooGo Live."}]}),
 component: LiveMessageWalletPage,
});
function LiveMessageWalletPage(){
 const {tenant,can}=useTenant();
 const [quantity,setQuantity]=useState("100");
 const [busy,setBusy]=useState(false);
 const [qosOperatorId,setQosOperatorId]=useState("");
 const [provider,setProvider]=useState<"qospay"|"fedapay">("qospay");
 const load=useServerFn(getLiveMessageWallet);
 const checkout=useServerFn(createLiveMessageCheckout);
 const loadOperators=useServerFn(getQosPayOperators);
 const loadPaymentConfig=useServerFn(paymentsConfigured);
 const configQuery=useQuery({queryKey:["live-payment-config",tenant.id],queryFn:()=>loadPaymentConfig(),staleTime:60_000,retry:1});
 const availableProviders=(["qospay","fedapay"] as const).filter((name)=>name==="qospay"?configQuery.data?.qospay:configQuery.data?.fedapay);
 const operatorsQuery=useQuery({queryKey:["qospay-operators",tenant.id],queryFn:()=>loadOperators({data:{tenantId:tenant.id}}),staleTime:60_000,retry:1});
 useEffect(()=>{if(provider==="qospay"&&!configQuery.data?.qospay&&configQuery.data?.fedapay)setProvider("fedapay");else if(provider==="fedapay"&&!configQuery.data?.fedapay&&configQuery.data?.qospay)setProvider("qospay");},[configQuery.data?.qospay,configQuery.data?.fedapay,provider]);
 const query=useQuery({queryKey:["live-message-wallet",tenant.id],queryFn:()=>load({data:{tenantId:tenant.id}})});
 const count=Math.max(1,Math.min(1000000,Math.floor(Number(quantity)||1)));
 const unitPrice=query.data?.pricing.unit_price_fcfa ?? 25;
 const total=count*unitPrice;
 if(tenant.sector!=="live_chat"||!can("billing.manage")) return <Forbidden/>;
 async function buy(){
  setBusy(true);
  try{
   const selectedOperatorId=qosOperatorId||operatorsQuery.data?.[0]?.operatorId;
   const result=await checkout({data:{tenantId:tenant.id,quantity:count,provider,...(provider==="qospay"&&selectedOperatorId?{qosOperatorId:selectedOperatorId}:{})}});
   if(result.status==="not_configured"){toast.error("Le prestataire sélectionné n’est pas activé sur la plateforme.");return;}
   if(result.status==="pending"){toast.success("Demande de paiement envoyée. Confirmez-la sur votre téléphone ; vos crédits seront ajoutés après confirmation.");return;}
   window.location.assign(result.url);
  }catch(e){const message=e instanceof Error?e.message:""; if(message.includes("qospay_operator_discovery_failed"))toast.error("QOSPAY ne parvient pas à charger les opérateurs. Vérifiez l’activation des routes de collecte auprès de QOSIC.");else if(message.includes("qospay_operator_unavailable"))toast.error("Aucun opérateur QOSPAY de collecte en XOF n’est actif pour le pays de cet espace. Contactez QOSIC pour activer les routes.");else if(message.includes("payment_phone_required"))toast.error("Ajoutez un numéro de téléphone valide aux coordonnées de votre espace.");else toast.error(message||"Impossible d’initialiser le paiement.");}
  finally{setBusy(false);}
 }
 const wallet=query.data?.wallet;
 return <div className="space-y-6">
  <PageHeader title="Messages & crédits" description="Suivez votre quota gratuit et achetez des messages supplémentaires."/>
  <div className="grid gap-4 sm:grid-cols-3">
   <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Messages gratuits envoyés</p><p className="mt-2 text-3xl font-semibold">{wallet?.free_sent_used??0}<span className="text-base text-muted-foreground"> / {query.data?.pricing.free_sent_quota ?? 5}</span></p></div>
   <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Messages gratuits reçus</p><p className="mt-2 text-3xl font-semibold">{wallet?.free_received_used??0}<span className="text-base text-muted-foreground"> / {query.data?.pricing.free_received_quota ?? 5}</span></p></div>
   <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Crédits disponibles</p><p className="mt-2 text-3xl font-semibold">{wallet?.paid_message_balance??0}</p></div>
  </div>
  <section className="rounded-xl border p-5 sm:p-6 space-y-4">
   <div className="flex items-center gap-3"><div className="rounded-lg bg-primary/10 p-3"><Wallet className="h-5 w-5"/></div><div><h2 className="font-semibold">Acheter des messages</h2><p className="text-sm text-muted-foreground">{unitPrice.toLocaleString("fr-FR")} FCFA par message prépayé, sans abonnement supplémentaire.</p></div></div>
   <label className="block text-sm font-medium" htmlFor="live-message-quantity">Nombre de messages</label>
   <Input id="live-message-quantity" type="number" min="1" max="1000000" value={quantity} onChange={e=>setQuantity(e.target.value)} />
   <div className="rounded-lg bg-muted/50 p-4 flex items-center justify-between gap-3"><div><p className="text-sm text-muted-foreground">Montant estimé</p><p className="text-2xl font-bold">{total.toLocaleString("fr-FR")} FCFA</p></div><p className="text-sm text-muted-foreground">{count.toLocaleString("fr-FR")} × {unitPrice.toLocaleString("fr-FR")} FCFA</p></div>
   <div className="space-y-2">
    <p className="text-sm font-medium">Prestataire Mobile Money</p>
    {configQuery.isLoading?<p className="text-xs text-muted-foreground">Vérification des prestataires…</p>:availableProviders.length===0?<p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">Aucun prestataire Mobile Money n’est activé. Contactez l’administrateur ElooGo.</p>:<div className="grid gap-2 sm:grid-cols-2">{availableProviders.map((item)=><button type="button" key={item} onClick={()=>setProvider(item)} className={`rounded-lg border p-3 text-left text-sm ${provider===item?"border-primary bg-primary/5 ring-1 ring-primary/30":"hover:border-foreground/30"}`}><span className="block font-semibold">{item==="qospay"?"QOSPAY":"FedaPay"}</span><span className="text-xs text-muted-foreground">{item==="qospay"?"Collecte Mobile Money via QOSIC":"Collecte Mobile Money via FedaPay"}</span></button>)}</div>}
   </div>
   {provider==="qospay"&&(operatorsQuery.data?.length??0)>0&&<div className="space-y-2"><label className="block text-sm font-medium" htmlFor="live-qos-operator">Opérateur Mobile Money</label><select id="live-qos-operator" className="h-10 w-full rounded-lg border bg-background px-3 text-sm" value={(qosOperatorId||operatorsQuery.data?.[0]?.operatorId||"")} onChange={e=>setQosOperatorId(e.target.value)}>{operatorsQuery.data?.map((operator:any)=><option key={operator.countryCode+operator.operatorId} value={operator.operatorId}>{operator.description} · {operator.name}</option>)}</select></div>}
   <Button onClick={buy} disabled={busy||query.isLoading||configQuery.isLoading||availableProviders.length===0||!Number.isInteger(Number(quantity))||Number(quantity)<1||Number(quantity)>1000000} className="w-full sm:w-auto">{busy?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<ArrowUpRight className="mr-2 h-4 w-4"/>}Acheter des crédits</Button>
   <p className="text-xs text-muted-foreground">Vos crédits sont ajoutés automatiquement après validation du paiement. Vous pourrez suivre chaque achat dans votre historique.</p>
  </section>
  <section className="rounded-xl border p-5">
   <h2 className="font-semibold mb-3">Historique des achats</h2>
   {query.isLoading?<p className="text-sm text-muted-foreground">Chargement…</p>:query.isError?<p className="text-sm text-destructive">Impossible de charger l’historique. Actualisez la page.</p>:!query.data?.purchases.length?<div className="py-6 text-center text-sm text-muted-foreground"><MessageCircle className="mx-auto mb-2 h-6 w-6"/>Aucun achat pour le moment.</div>:<div className="divide-y">{query.data.purchases.map((p:any)=><div key={p.id} className="flex items-center justify-between gap-3 py-3"><div><p className="font-medium">{p.message_quantity.toLocaleString("fr-FR")} messages</p><p className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleString("fr-FR")}</p></div><div className="text-right"><p className="font-semibold">{Number(p.total_fcfa).toLocaleString("fr-FR")} FCFA</p><p className="text-xs text-muted-foreground">{p.status==="paid"?"Payé":p.status==="pending"?"En attente":p.status==="failed"?"Échoué":"Annulé"}</p></div></div>)}</div>}
  </section>
 </div>;
}
