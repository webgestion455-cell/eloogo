import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Activity, Building2, CreditCard, MessageCircle, RefreshCw, Wallet } from "lucide-react";

type Settings = { unit_price_fcfa: number; inactive_unit_price_fcfa: number; free_sent_quota: number; free_received_quota: number };
type Tenant = { id: string; name: string; slug: string; created_at: string; plan_code: string; };
type WalletRow = { tenant_id: string; free_sent_used: number; free_received_used: number; paid_message_balance: number };
type Purchase = { tenant_id: string; message_quantity: number; total_fcfa: number; status: string; };

const money = (value: number) => `${Number(value || 0).toLocaleString("fr-FR")} FCFA`;

export function LiveMessageAdmin() {
  const qc = useQueryClient();
  const [price, setPrice] = useState("25");
  const [inactivePrice, setInactivePrice] = useState("75");
  const [sent, setSent] = useState("5");
  const [received, setReceived] = useState("5");
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ["admin-live-message-analytics"],
    refetchInterval: 30000,
    queryFn: async () => {
      const [settingsRes, analyticsRes] = await Promise.all([
        (db as any).from("platform_live_message_settings").select("unit_price_fcfa,inactive_unit_price_fcfa,free_sent_quota,free_received_quota").eq("id", true).single(),
        db.rpc("admin_live_message_analytics"),
      ]);
      if (settingsRes.error) throw settingsRes.error;
      if (analyticsRes.error) throw analyticsRes.error;
      const a = analyticsRes.data as {
        totalTenants:number; paidAmount:number; paidCredits:number; pending:number; failed:number;
        remainingCredits:number; freeSent:number; freeReceived:number; customerChats:number; customerEmails:number;
        tenants:Array<{id:string;name:string;slug:string;created_at:string;plan_code:string;wallet:WalletRow|null;
          subscription:{status:string;plan_code:string}|null;purchases:Purchase[]}>;
      };
      return {
        settings: settingsRes.data as Settings,
        tenants: a.tenants ?? [],
        totalTenants: a.totalTenants ?? 0,
        paidAmount: Number(a.paidAmount ?? 0),
        paidCredits: Number(a.paidCredits ?? 0),
        pending: a.pending ?? 0,
        failed: a.failed ?? 0,
        remainingCredits: Number(a.remainingCredits ?? 0),
        freeSent: Number(a.freeSent ?? 0),
        freeReceived: Number(a.freeReceived ?? 0),
        customerChats: a.customerChats ?? 0,
        customerEmails: a.customerEmails ?? 0,
      };

    },
  });

  useEffect(() => {
    if (query.data?.settings) {
      setPrice(String(query.data.settings.unit_price_fcfa));
      setInactivePrice(String(query.data.settings.inactive_unit_price_fcfa));
      setSent(String(query.data.settings.free_sent_quota));
      setReceived(String(query.data.settings.free_received_quota));
    }
  }, [query.data?.settings]);

  async function save() {
    const unit_price_fcfa = Number(price), inactive_unit_price_fcfa = Number(inactivePrice), free_sent_quota = Number(sent), free_received_quota = Number(received);
    if (![unit_price_fcfa, inactive_unit_price_fcfa, free_sent_quota, free_received_quota].every(Number.isInteger) || unit_price_fcfa < 1 || unit_price_fcfa > 1000000 || inactive_unit_price_fcfa < unit_price_fcfa || inactive_unit_price_fcfa > 1000000 || free_sent_quota < 0 || free_received_quota < 0 || free_sent_quota > 1000000 || free_received_quota > 1000000) {
      toast.error("Vérifiez les prix et quotas saisis."); return;
    }
    setSaving(true);
    const { error } = await (db as any).from("platform_live_message_settings").update({ unit_price_fcfa, inactive_unit_price_fcfa, free_sent_quota, free_received_quota, updated_at: new Date().toISOString() }).eq("id", true);
    setSaving(false);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success("Tarification et quotas ElooGo Live mis à jour.");
    await qc.invalidateQueries({ queryKey: ["admin-live-message-analytics"] });
    await qc.invalidateQueries({ queryKey: ["live-message-wallet"] });
  }

  if (query.isLoading) return <div className="rounded-2xl border bg-card p-8 text-sm text-muted-foreground">Chargement des données réelles ElooGo Live…</div>;
  if (query.isError || !query.data) return <div role="alert" className="rounded-2xl border border-destructive/30 bg-card p-6"><p className="font-semibold">Les données ElooGo Live n’ont pas pu être chargées.</p><Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>Réessayer</Button></div>;
  const d = query.data;
  return <div className="space-y-6">
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Tarification et quotas ElooGo Live</h2><p className="mt-1 text-sm text-muted-foreground">Le prix est déterminé automatiquement selon l’état réel de l’abonnement, côté serveur.</p></div><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700">Configuration active</span></div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="space-y-1.5 text-sm font-medium">Prix abonné (FCFA / crédit)<Input type="number" min="1" max="1000000" value={price} onChange={e=>setPrice(e.target.value)}/></label>
        <label className="space-y-1.5 text-sm font-medium">Prix sans abonnement (FCFA / crédit)<Input type="number" min="1" max="1000000" value={inactivePrice} onChange={e=>setInactivePrice(e.target.value)}/></label>
        <label className="space-y-1.5 text-sm font-medium">Quota gratuit envoyé<Input type="number" min="0" max="1000000" value={sent} onChange={e=>setSent(e.target.value)}/></label>
        <label className="space-y-1.5 text-sm font-medium">Quota gratuit reçu<Input type="number" min="0" max="1000000" value={received} onChange={e=>setReceived(e.target.value)}/></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">Tarifs actuellement configurés : {money(d.settings.unit_price_fcfa)} avec abonnement et {money(d.settings.inactive_unit_price_fcfa)} sans abonnement. Les crédits déjà achetés et les achats historiques ne sont jamais modifiés.</p><Button onClick={()=>void save()} disabled={saving}>{saving?"Enregistrement…":"Enregistrer les paramètres"}</Button></div>
    </section>
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[
        {label:"Entreprises Live inscrites",value:d.totalTenants,icon:Building2},
        {label:"Revenus crédits encaissés",value:money(d.paidAmount),icon:CreditCard},
        {label:"Crédits payés vendus",value:d.paidCredits.toLocaleString("fr-FR"),icon:Wallet},
        {label:"Crédits payés disponibles",value:d.remainingCredits.toLocaleString("fr-FR"),icon:Activity},
        {label:"Conversations clients",value:d.customerChats,icon:MessageCircle},
        {label:"Conversations e-mail",value:d.customerEmails,icon:MessageCircle},
        {label:"Achats en attente",value:d.pending,icon:RefreshCw},
        {label:"Achats échoués",value:d.failed,icon:CreditCard},
      ].map(k=><div key={k.label} className="rounded-2xl border bg-card p-4"><k.icon className="h-5 w-5 text-muted-foreground"/><p className="mt-3 text-xs text-muted-foreground">{k.label}</p><p className="mt-1 break-words text-xl font-semibold tabular-nums">{k.value}</p></div>)}
    </section>
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="border-b p-5"><h2 className="font-semibold">Entreprises ElooGo Live</h2><p className="mt-1 text-sm text-muted-foreground">Données synchronisées depuis les entreprises, abonnements, portefeuilles et achats réellement enregistrés.</p></div>
      <div className="divide-y">
        {d.tenants.map(t=><article key={t.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] sm:items-center">
          <div className="min-w-0"><p className="truncate font-semibold">{t.name}</p><p className="truncate text-xs text-muted-foreground">/app/{t.slug} · Inscrite le {new Date(t.created_at).toLocaleDateString("fr-FR")}</p><p className="mt-1 text-xs text-muted-foreground">Abonnement : {t.subscription?.status ?? "Non renseigné"} · {t.subscription?.plan_code ?? t.plan_code ?? "—"}</p></div>
          <div><p className="text-xs text-muted-foreground">Crédits disponibles</p><p className="font-semibold">{t.wallet?.paid_message_balance ?? 0}</p></div>
          <div><p className="text-xs text-muted-foreground">Gratuit utilisé (envoyés / reçus)</p><p className="font-semibold">{t.wallet?.free_sent_used ?? 0} / {t.wallet?.free_received_used ?? 0}</p></div>
          <div><p className="text-xs text-muted-foreground">Achats payés</p><p className="font-semibold">{t.purchases.filter(p=>p.status==="paid").length} · {money(t.purchases.filter(p=>p.status==="paid").reduce((sum,p)=>sum+Number(p.total_fcfa),0))}</p></div>
        </article>)}
        {!d.tenants.length && <p className="p-8 text-center text-sm text-muted-foreground">Aucune entreprise ElooGo Live enregistrée.</p>}
      </div>
    </section>
  </div>;
}
