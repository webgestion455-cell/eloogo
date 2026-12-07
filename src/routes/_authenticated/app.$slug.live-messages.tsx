import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Wallet, ArrowUpRight, Loader2 } from "lucide-react";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLiveMessageWallet } from "@/lib/live-messages.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/live-messages")({
 head: () => ({meta:[{title:"Messages & crédits — ElooGo Live"},{name:"description",content:"Consommation et achat de messages ElooGo Live."}]}),
 component: LiveMessageWalletPage,
});
function LiveMessageWalletPage(){
 const {tenant,can}=useTenant();
 const [quantity,setQuantity]=useState("100");
 const [busy,setBusy]=useState(false);
 const load=useServerFn(getLiveMessageWallet);
 const query=useQuery({queryKey:["live-message-wallet",tenant.id],queryFn:()=>load({data:{tenantId:tenant.id}}),refetchInterval:30000});
 const count=Math.max(1,Math.min(1000000,Math.floor(Number(quantity)||1)));
 const unitPrice=query.data?.pricing.unit_price_fcfa ?? 25;
 const total=count*unitPrice;
 if(tenant.sector!=="live_chat"||!can("billing.manage")) return <Forbidden/>;
 function buy(){
  setBusy(true);
  window.location.assign(`/app/${tenant.slug}/payment?purpose=live&quantity=${count}&region=africa`);
 }
 const wallet=query.data?.wallet;
 return <div className="space-y-6">
  <PageHeader title="Messages & crédits" description="Suivez votre quota gratuit et achetez des messages supplémentaires."/>
  <div className="grid gap-4 sm:grid-cols-3">
   <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border p-4 sm:p-5"><p className="min-w-0 flex-1 text-sm leading-5 text-muted-foreground">Messages gratuits envoyés</p><p className="shrink-0 text-right text-2xl font-semibold tabular-nums">{wallet?.free_sent_used??0}<span className="text-base font-medium text-muted-foreground"> / {query.data?.pricing.free_sent_quota ?? 5}</span></p></div>
   <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border p-4 sm:p-5"><p className="min-w-0 flex-1 text-sm leading-5 text-muted-foreground">Messages gratuits reçus</p><p className="shrink-0 text-right text-2xl font-semibold tabular-nums">{wallet?.free_received_used??0}<span className="text-base font-medium text-muted-foreground"> / {query.data?.pricing.free_received_quota ?? 5}</span></p></div>
   <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border p-4 sm:p-5"><p className="min-w-0 flex-1 text-sm leading-5 text-muted-foreground">Crédits disponibles</p><p className="shrink-0 text-right text-2xl font-semibold tabular-nums">{wallet?.paid_message_balance??0}</p></div>
  </div>
  <section className="rounded-xl border p-5 sm:p-6 space-y-4">
   <div className="flex items-center gap-3"><div className="rounded-lg bg-primary/10 p-3"><Wallet className="h-5 w-5"/></div><div><h2 className="font-semibold">Acheter des messages</h2><p className="text-sm text-muted-foreground">{unitPrice.toLocaleString("fr-FR")} FCFA par crédit · {query.data?.pricing.is_preferential ? "tarif abonné" : "tarif standard sans abonnement"}.</p></div></div>
   <div className="rounded-lg border bg-muted/30 p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-muted-foreground">Tarif avec abonnement</span><strong>{(query.data?.pricing.subscriber_unit_price_fcfa ?? 25).toLocaleString("fr-FR")} FCFA / crédit</strong></div>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-2"><span className="text-muted-foreground">Tarif sans abonnement</span><strong>{(query.data?.pricing.inactive_unit_price_fcfa ?? 75).toLocaleString("fr-FR")} FCFA / crédit</strong></div>
    {query.data?.pricing.grace_ends_at && <p className="mt-2 text-xs text-muted-foreground">Fin de la période de grâce : {new Date(query.data.pricing.grace_ends_at).toLocaleString("fr-FR")}</p>}
   </div>
   <label className="block text-sm font-medium" htmlFor="live-message-quantity">Nombre de messages</label>
   <Input id="live-message-quantity" type="number" min="1" max="1000000" value={quantity} onChange={e=>setQuantity(e.target.value)} />
   <div className="rounded-lg bg-muted/50 p-4 flex items-center justify-between gap-3"><div><p className="text-sm text-muted-foreground">Montant estimé</p><p className="text-2xl font-bold">{total.toLocaleString("fr-FR")} FCFA</p></div><p className="text-sm text-muted-foreground">{count.toLocaleString("fr-FR")} × {unitPrice.toLocaleString("fr-FR")} FCFA</p></div>
   <Button onClick={buy} disabled={busy||query.isLoading||!Number.isInteger(Number(quantity))||Number(quantity)<1||Number(quantity)>1000000} className="w-full sm:w-auto">{busy?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<ArrowUpRight className="mr-2 h-4 w-4"/>}Acheter des crédits</Button>
   <p className="text-xs text-muted-foreground">Vos crédits sont ajoutés automatiquement après validation du paiement. Vous pourrez suivre chaque achat dans votre historique.</p>
  </section>
  <section className="rounded-xl border p-5">
   <h2 className="font-semibold mb-3">Historique des achats</h2>
   {query.isLoading?<p className="text-sm text-muted-foreground">Chargement…</p>:query.isError?<p className="text-sm text-destructive">Impossible de charger l’historique. Actualisez la page.</p>:!query.data?.purchases.length?<div className="py-6 text-center text-sm text-muted-foreground"><MessageCircle className="mx-auto mb-2 h-6 w-6"/>Aucun achat pour le moment.</div>:<div className="divide-y">{query.data.purchases.map((p:any)=><div key={p.id} className="flex items-center justify-between gap-3 py-3"><div><p className="font-medium">{p.message_quantity.toLocaleString("fr-FR")} messages</p><p className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleString("fr-FR")}</p></div><div className="text-right"><p className="font-semibold">{Number(p.total_fcfa).toLocaleString("fr-FR")} FCFA</p><p className="text-xs text-muted-foreground">{p.status==="paid"?"Payé":p.status==="pending"?"En attente":p.status==="failed"?"Échoué":"Annulé"}</p></div></div>)}</div>}
  </section>
 </div>;
}
