import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Minus, Download } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney, formatDateTime, t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { useOrders, NEXT_STATUS, type Order } from "@/modules/restaurant/useOrders";
import { orderNeedsPaymentConfirmation, resolveOrderPaymentFlow } from "@/modules/orders/payment-flow";
import { cancelPendingOrder, confirmManualOrderPayment, createPosOrder, recordPosPayment } from "@/lib/order-checkout.functions";
import { sendOrderConfirmation } from "@/lib/email.functions";
import { printOfficialReceipt } from "@/lib/pdf-export";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, Pill, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/app/$slug/orders")({
  head: () => ({ meta: [{ title: "Commandes — ElooGo" }, { name: "description", content: "Gestion des commandes." }, { property: "og:title", content: "Commandes — ElooGo" }, { property: "og:description", content: "Gestion des commandes." }] }),
  component: Orders,
});

const PAYMENT_LABELS: Record<string, string> = { cash: "Espèces", mobile_money: "Mobile Money", card: "Carte bancaire", transfer: "Virement" };

const FILTERS = [
  { id: "active", label: "En cours", statuses: ["received", "preparing", "ready", "out_for_delivery"] },
  { id: "done", label: "Terminées", statuses: ["delivered", "completed"] },
  { id: "pending", label: "Paiement en attente", statuses: ["received", "preparing", "ready", "out_for_delivery"] },
  { id: "cancelled", label: "Annulées", statuses: ["cancelled"] },
];

function Orders() {
  const { tenant, can } = useTenant();
  const confirmPayment = useServerFn(confirmManualOrderPayment);
  const [paymentUpdating, setPaymentUpdating] = useState<string | null>(null);
  const [filter, setFilter] = useState("active");
  const [creating, setCreating] = useState(false);
  const { data: queriedOrders } = useOrders(
    tenant.id,
    FILTERS.find((f) => f.id === filter)!.statuses,
    filter === "pending",
  );
  const orders = (queriedOrders ?? []).filter((o) => {
    if (filter !== "pending") return true;
    return orderNeedsPaymentConfirmation(o);
  });
  const { data: drivers = [] } = useQuery({
    queryKey: ["drivers", tenant.id],
    enabled: can("orders.manage"),
    queryFn: async () => (await db.from("drivers").select("id, name").eq("tenant_id", tenant.id).eq("active", true)).data ?? [],
  });
  if (!can("orders.view")) return <Forbidden />;

  async function update(o: Order, patch: Partial<Order>) {
    const { error } = await db.from("orders").update(patch).eq("id", o.id);
    if (error) toast.error(friendlyError(error));
  }

  async function cancelOrder(o: Order) {
    const onlineUnpaid = resolveOrderPaymentFlow(o) === "online" && o.payment_status !== "paid";
    if (onlineUnpaid) {
      try {
        const result = await cancelPendingOrder({ data: { orderId: o.id, trackingToken: o.tracking_token } });
        if (!result.ok && result.paymentStatus !== "cancelled") {
          toast.error(result.paymentStatus === "paid"
            ? "Cette commande a déjà été payée et ne peut pas être annulée depuis la file des paiements en attente."
            : "Impossible d'annuler ce paiement en attente.");
          return;
        }
        toast.success("Commande en attente annulée.");
        return;
      } catch (error) {
        toast.error(friendlyError(error));
        return;
      }
    }
    await update(o, { status: "cancelled" });
  }

  return (
    <>
      <PageHeader
        title={["commerce", "fashion"].includes(tenant.sector) ? "Commandes clients" : "Commandes"}
        desc={["commerce", "fashion"].includes(tenant.sector) ? "Commandes reçues depuis votre boutique en ligne." : "Mises à jour en temps réel."}
        actions={!["commerce", "fashion"].includes(tenant.sector) && can("orders.manage") && <Button onClick={() => setCreating(true)}><Plus className="mr-2 h-4 w-4" />Commande en salle</Button>}
      />
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => <Button key={f.id} size="sm" variant={filter === f.id ? "default" : "outline"} onClick={() => setFilter(f.id)}>{f.label}</Button>)}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {orders?.length === 0 && <p className="text-muted-foreground">Aucune commande.</p>}
        {orders?.map((o) => {
          const next = NEXT_STATUS[o.type]?.[o.status];
          return (
            <div key={o.id} className="rounded-xl border bg-card p-4 shadow-soft">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">#{o.number} · {o.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{["commerce", "fashion"].includes(tenant.sector) ? "Boutique en ligne" : t(`type.${o.type}`)}{o.table_label ? ` · Table ${o.table_label}` : ""} · {formatDateTime(o.created_at)} · {o.customer_phone}</p>
                  {(() => {
                    const flow = resolveOrderPaymentFlow(o);
                    const awaitingPayment = orderNeedsPaymentConfirmation(o);
                    return <>
                      <p className="mt-1 text-xs text-muted-foreground">Encaissement : <span className={o.payment_status === "paid" ? "font-semibold text-success" : "font-semibold text-destructive"}>{o.payment_status === "paid" ? "Réglé" : flow === "manual" ? "Règlement manuel à confirmer" : flow === "online" ? "Paiement en ligne non confirmé" : "À encaisser"}</span>{o.payment_method ? ` · ${PAYMENT_LABELS[o.payment_method] ?? o.payment_method}` : ""}{o.payment_reference ? ` · Réf. ${o.payment_reference}` : ""}</p>
                      {awaitingPayment && <p className="mt-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{flow === "manual" ? "Vérifiez la réception réelle des fonds, puis confirmez-la ici. La préparation restera bloquée jusque-là." : "Le prestataire doit confirmer le paiement. Ne préparez pas cette commande avant confirmation."}</p>}
                      <Pill tone={awaitingPayment ? "pending" : o.status}>{awaitingPayment ? (flow === "manual" ? "Paiement manuel à confirmer" : "Paiement en attente") : ["commerce", "fashion"].includes(tenant.sector) && o.status === "ready" ? (tenant.locale === "en" ? "Ready to ship" : "Prête à expédier") : t(`status.${o.status}`, tenant.locale)}</Pill>
                    </>;
                  })()}
                </div>
              </div>
              <ul className="mt-3 space-y-2 text-sm">{o.items.map((i, k) => <li key={k} className="flex min-w-0 items-center gap-3 rounded-lg border border-border/60 p-2">
                {(i.image_url || i.image) ? <img src={i.image_url || i.image || ""} alt={i.name} loading="lazy" decoding="async" className="h-14 w-14 shrink-0 rounded-md border object-cover" /> : <span aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-md border bg-muted text-[10px] text-muted-foreground">Article</span>}
                <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{i.qty} × {i.name}</span><span className="shrink-0 whitespace-nowrap text-right text-muted-foreground">{formatMoney(i.price * i.qty, tenant.currency)}</span>
              </li>)}</ul>
              {o.delivery_address && <p className="mt-2 text-xs text-muted-foreground">Adresse : {o.delivery_address}</p>}
              {o.notes && <p className="mt-1 text-xs text-muted-foreground">Note : {o.notes}</p>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <span className="font-semibold">{formatMoney(Number(o.total), tenant.currency)}{Number(o.discount) > 0 && <span className="ml-2 text-xs text-success">-{formatMoney(Number(o.discount), tenant.currency)}</span>}</span>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => printOfficialReceipt({
                    type: "purchase",
                    receiptNumber: `CMD-${o.number}`,
                    orderNumber: o.number,
                    date: formatDateTime(o.created_at),
                    tenantName: tenant.name,
                    tenantPhone: tenant.phone,
                    tenantEmail: tenant.email,
                    tenantAddress: [tenant.address, tenant.city, tenant.country].filter(Boolean).join(", "),
                    tenantCurrency: tenant.currency,
                    customerName: o.customer_name,
                    customerPhone: o.customer_phone,
                    items: o.items.map((item) => ({ label: item.name, qty: item.qty, unitPrice: Number(item.price), total: Number(item.price) * Number(item.qty) })),
                    subtotal: Number(o.subtotal),
                    discount: Number(o.discount),
                    total: Number(o.total),
                    amountPaid: o.payment_status === "paid" ? Number(o.total) : 0,
                    balanceDue: o.payment_status === "paid" ? 0 : Number(o.total),
                    paymentStatus: o.status === "cancelled" ? "cancelled" : o.payment_status === "paid" ? "paid" : "pending",
                    paymentMethod: PAYMENT_LABELS[o.payment_method ?? ""] ?? o.payment_method ?? "Non renseigné",
                    transactionRef: o.payment_reference,
                    notes: o.notes,
                  })}>
                    <Download className="mr-1.5 h-4 w-4" /> Reçu PDF
                  </Button>
                {can("orders.manage") && (
                  <div className="flex flex-wrap justify-end gap-2">
                    {o.type === "delivery" && ["received", "preparing", "ready"].includes(o.status) && !orderNeedsPaymentConfirmation(o) && (
                      <select className="h-8 rounded-md border bg-background px-2 text-xs" value={o.driver_id ?? ""} onChange={(e) => update(o, { driver_id: e.target.value || undefined } as Partial<Order>)}>
                        <option value="">Livreur…</option>{drivers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    )}
                    {(() => {
                      const flow = resolveOrderPaymentFlow(o);
                      const needsManualConfirmation = ["cash", "manual"].includes(flow) && o.payment_status !== "paid" && o.status !== "cancelled";
                      return needsManualConfirmation && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={paymentUpdating === o.id}
                          onClick={async () => {
                            setPaymentUpdating(o.id);
                            try {
                              await confirmPayment({ data: { tenantId: tenant.id, orderId: o.id } });
                              toast.success(flow === "manual" ? "Réception du paiement confirmée. La commande peut maintenant être préparée." : "Encaissement confirmé. Le reçu officiel est maintenant disponible.");
                              void sendOrderConfirmation({ data: { token: o.tracking_token, origin: window.location.origin } })
                                .catch((emailError) => console.error("Payment receipt email could not be sent:", emailError));
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : "Impossible de confirmer le règlement.");
                            } finally {
                              setPaymentUpdating(null);
                            }
                          }}
                        >
                          {paymentUpdating === o.id ? "Enregistrement…" : flow === "manual" ? "Confirmer la réception du paiement" : "Confirmer l'encaissement"}
                        </Button>
                      );
                    })()}
                    {!["cancelled", "completed", "delivered"].includes(o.status) && <Button size="sm" variant="ghost" onClick={() => cancelOrder(o)}>Annuler</Button>}
                    {next && !orderNeedsPaymentConfirmation(o) && <Button size="sm" onClick={() => update(o, { status: next })}>{["commerce", "fashion"].includes(tenant.sector) && next === "ready" ? (tenant.locale === "en" ? "Ready to ship" : "Prête à expédier") : t(`status.${next}`, tenant.locale)}</Button>}
                  </div>
                )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {creating && <NewOrder onClose={() => setCreating(false)} />}
    </>
  );
}

function NewOrder({ onClose }: { onClose: () => void }) {
  const { tenant } = useTenant();
  const createOrder = useServerFn(createPosOrder);
  const recordPayment = useServerFn(recordPosPayment);
  const qc = useQueryClient();
  const [table, setTable] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [cashReceived, setCashReceived] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const { data } = useQuery({
    queryKey: ["pos", tenant.id],
    enabled: creating && can("orders.manage"),
    queryFn: async () => {
      const [items, tables, shift] = await Promise.all([
        db.from("menu_items").select("id, name, price").eq("tenant_id", tenant.id).eq("available", true).order("sort"),
        db.from("dining_tables").select("label").eq("tenant_id", tenant.id).order("label"),
        db.from("restaurant_cash_shifts").select("id, opened_at").eq("tenant_id", tenant.id).eq("status", "open").maybeSingle(),
      ]);
      if (items.error) throw items.error;
      if (tables.error) throw tables.error;
      if (shift.error) throw shift.error;
      return { items: items.data ?? [], tables: tables.data ?? [], shift: shift.data };
    },
  });
  const total = (data?.items ?? []).reduce((s, i) => s + (cart[i.id] ?? 0) * Number(i.price), 0);
  async function submit() {
    const items = Object.entries(cart).filter(([, q]) => q > 0).map(([item_id, qty]) => ({ item_id, qty }));
    if (!items.length) return toast.error("Ajoutez au moins un article.");
    if (!data?.shift) return toast.error("Ouvrez une session de caisse avant d'encaisser une commande en salle.");
    if (paymentMethod === "cash" && (!cashReceived.trim() || Number(cashReceived) < total)) {
      return toast.error("Le montant reçu doit être supérieur ou égal au total de la commande.");
    }
    let created: { order_id?: string } | null = null;
    try {
      created = await createOrder({ data: { tenantId: tenant.id, slug: tenant.slug, table, items } });
    } catch (error) {
      return toast.error(error instanceof Error ? error.message : "Impossible de créer la commande.");
    }
    const orderId = created?.order_id;
    if (!orderId) return toast.error("La commande a été créée sans référence d'encaissement. Vérifiez la liste des commandes.");
    try {
      await recordPayment({ data: {
        tenantId: tenant.id,
        orderId,
        paymentMethod: paymentMethod as "cash" | "mobile_money" | "card" | "transfer",
        paymentReference: paymentReference.trim(),
        cashReceived: Number(cashReceived) || 0,
      } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Commande créée, mais encaissement non enregistré. Vérifiez son statut avant de recommencer.");
      return;
    }
    toast.success("Encaissement confirmé. La commande est envoyée en cuisine.");
    qc.invalidateQueries({ queryKey: ["orders", tenant.id] });
    onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Commande en salle</DialogTitle></DialogHeader>
        <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={table} onChange={(e) => setTable(e.target.value)}>
          <option value="">Choisir une table</option>{data?.tables.map((t) => <option key={t.label}>{t.label}</option>)}
        </select>
        <div className="space-y-1.5">
          <Label htmlFor="pos-payment-method">Mode de paiement reçu</Label>
          <select id="pos-payment-method" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
            <option value="cash">Espèces</option><option value="mobile_money">Mobile Money</option><option value="card">Carte bancaire</option><option value="transfer">Virement</option>
          </select>
        </div>
        {paymentMethod === "cash" ? <div className="space-y-1.5"><Label htmlFor="pos-cash-received">Montant reçu ({tenant.currency})</Label><Input id="pos-cash-received" type="number" min={total} step="0.01" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)} placeholder={String(total)} /><p className="text-xs text-muted-foreground">Monnaie à rendre : {formatMoney(Math.max(0, (Number(cashReceived) || 0) - total), tenant.currency)}</p></div> : <div className="space-y-1.5"><Label htmlFor="pos-payment-reference">Référence de paiement (optionnelle)</Label><Input id="pos-payment-reference" maxLength={120} value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Référence de transaction" /></div>}
        <ul className="divide-y">
          {data?.items.map((i) => (
            <li key={i.id} className="flex items-center justify-between py-2 text-sm">
              <span className="min-w-0 truncate">{i.name} <span className="text-muted-foreground">{formatMoney(Number(i.price), tenant.currency)}</span></span>
              <span className="flex items-center gap-2">
                <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => setCart({ ...cart, [i.id]: Math.max(0, (cart[i.id] ?? 0) - 1) })}><Minus className="h-3 w-3" /></Button>
                <span className="w-5 text-center">{cart[i.id] ?? 0}</span>
                <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => setCart({ ...cart, [i.id]: (cart[i.id] ?? 0) + 1 })}><Plus className="h-3 w-3" /></Button>
              </span>
            </li>
          ))}
        </ul>
        <Input type="hidden" />
        {!data?.shift && <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">Aucune session ouverte. Ouvrez la caisse avant de valider une vente.</p>}
        <Button onClick={submit} disabled={!data || !data.shift || total <= 0 || (paymentMethod === "cash" && (!cashReceived.trim() || Number(cashReceived) < total))}>Confirmer l'encaissement · {formatMoney(total, tenant.currency)}</Button>
      </DialogContent>
    </Dialog>
  );
}
