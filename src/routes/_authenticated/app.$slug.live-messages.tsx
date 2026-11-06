import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { MessageCircle, Wallet, ArrowUpRight } from "lucide-react";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLiveMessageWallet } from "@/lib/live-messages.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/live-messages")({
  head: () => ({ meta: [{ title: "Messages & crédits — ElooGo Live" }, { name: "description", content: "Consommation et achat de messages ElooGo Live." }] }),
  component: LiveMessageWalletPage,
});

function LiveMessageWalletPage() {
  const { tenant, can } = useTenant();
  const [quantity, setQuantity] = useState("100");
  const load = useServerFn(getLiveMessageWallet);
  const query = useQuery({ queryKey: ["live-message-wallet", tenant.id], queryFn: () => load({ data: { tenantId: tenant.id } }) });
  const count = Math.max(1, Math.min(1000000, Math.floor(Number(quantity) || 1)));
  const unitPrice = query.data?.pricing.unit_price_fcfa ?? 25;
  const total = count * unitPrice;
  if (tenant.sector !== "live_chat" || !can("billing.manage")) return <Forbidden />;

  function continueToCheckout() {
    const params = new URLSearchParams({ type: "live", quantity: String(count) });
    window.location.assign(`/app/${tenant.slug}/payment-checkout?${params.toString()}`);
  }

  const wallet = query.data?.wallet;
  return <div className="space-y-6">
    <PageHeader title="Messages & crédits" description="Suivez votre quota gratuit et achetez des messages supplémentaires." />
    <div className="grid gap-4 sm:grid-cols-3">
      <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Messages gratuits envoyés</p><p className="mt-2 text-3xl font-semibold">{wallet?.free_sent_used ?? 0}<span className="text-base text-muted-foreground"> / {query.data?.pricing.free_sent_quota ?? 5}</span></p></div>
      <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Messages gratuits reçus</p><p className="mt-2 text-3xl font-semibold">{wallet?.free_received_used ?? 0}<span className="text-base text-muted-foreground"> / {query.data?.pricing.free_received_quota ?? 5}</span></p></div>
      <div className="rounded-xl border p-5"><p className="text-sm text-muted-foreground">Crédits disponibles</p><p className="mt-2 text-3xl font-semibold">{wallet?.paid_message_balance ?? 0}</p></div>
    </div>
    <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-soft sm:p-6">
      <div className="flex items-center gap-3"><div className="rounded-xl bg-primary/10 p-3"><Wallet className="h-5 w-5" /></div><div><h2 className="font-semibold">Acheter des messages</h2><p className="text-sm text-muted-foreground">{unitPrice.toLocaleString("fr-FR")} FCFA par message prépayé, sans abonnement supplémentaire.</p></div></div>
      <label className="block text-sm font-medium" htmlFor="live-message-quantity">Nombre de messages</label>
      <Input id="live-message-quantity" type="number" min="1" max="1000000" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
      <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 p-4"><div><p className="text-sm text-muted-foreground">Montant estimé</p><p className="text-2xl font-bold tabular-nums">{total.toLocaleString("fr-FR")} FCFA</p></div><p className="text-right text-sm text-muted-foreground">{count.toLocaleString("fr-FR")} × {unitPrice.toLocaleString("fr-FR")} FCFA</p></div>
      <Button className="w-full rounded-full sm:w-auto" disabled={query.isLoading || query.isError} onClick={continueToCheckout}>Continuer vers le paiement sécurisé <ArrowUpRight className="ml-2 h-4 w-4" /></Button>
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><MessageCircle className="h-4 w-4" />Vous choisirez votre opérateur ou votre moyen de paiement sur la page centrale ElooGo.</p>
    </section>
  </div>;
}
