import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatDateTime, t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Pill, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/app/$slug/reservations")({
  head: () => ({ meta: [{ title: "Réservations — Vitrelo" }, { name: "description", content: "Réservations et plan de salle." }, { property: "og:title", content: "Réservations — Vitrelo" }, { property: "og:description", content: "Réservations et plan de salle." }] }),
  component: Reservations,
});

const STATUSES = ["pending", "confirmed", "seated", "completed", "cancelled", "no_show"];

function Reservations() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [label, setLabel] = useState("");
  const [seats, setSeats] = useState(4);
  const { data } = useQuery({
    queryKey: ["res", tenant.id],
    queryFn: async () => {
      const from = new Date(); from.setHours(0, 0, 0, 0);
      const [r, tb] = await Promise.all([
        db.from("reservations").select("*").eq("tenant_id", tenant.id).gte("starts_at", from.toISOString()).order("starts_at"),
        db.from("dining_tables").select("*").eq("tenant_id", tenant.id).order("label"),
      ]);
      return { res: r.data ?? [], tables: tb.data ?? [] };
    },
  });
  if (!can("reservations.manage")) return <Forbidden />;
  const refresh = () => qc.invalidateQueries({ queryKey: ["res", tenant.id] });
  async function patch(id: string, p: Record<string, unknown>) {
    const { error } = await db.from("reservations").update(p).eq("id", id);
    if (error) toast.error(friendlyError(error)); else refresh();
  }
  async function addTable() {
    if (!label.trim()) return;
    const { error } = await db.from("dining_tables").insert({ tenant_id: tenant.id, label: label.trim(), seats });
    if (error) return toast.error("Ce nom de table existe déjà.");
    setLabel(""); refresh();
  }
  const capacity = Number(tenant.settings.capacity ?? 40);

  return (
    <>
      <PageHeader title="Réservations" desc={`Capacité par créneau de 2h : ${capacity} couverts (modifiable dans Paramètres).`} />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border bg-card p-5 shadow-soft lg:col-span-2">
          <h2 className="text-lg font-semibold text-foreground">À venir</h2>
          <ul className="mt-3 divide-y">
            {data?.res.length === 0 && <li className="py-6 text-sm text-muted-foreground">Aucune réservation à venir.</li>}
            {data?.res.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1"><p className="font-medium text-foreground">{r.customer_name} · {r.party_size} pers.</p><p className="text-xs text-muted-foreground">{formatDateTime(r.starts_at)} · {r.phone}{r.notes ? ` · ${r.notes}` : ""}</p></div>
                <select className="h-8 rounded-md border bg-background px-2 text-xs" value={r.table_id ?? ""} onChange={(e) => patch(r.id, { table_id: e.target.value || null })}>
                  <option value="">Table…</option>{data.tables.map((tb) => <option key={tb.id} value={tb.id}>{tb.label} ({tb.seats})</option>)}
                </select>
                <select className="h-8 rounded-md border bg-background px-2 text-xs" value={r.status} onChange={(e) => patch(r.id, { status: e.target.value })}>
                  {STATUSES.map((s) => <option key={s} value={s}>{t(`res.${s}`)}</option>)}
                </select>
                <Pill tone={r.status}>{t(`res.${r.status}`)}</Pill>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-semibold text-foreground">Plan de salle & QR</h2>
          <p className="mt-1 text-xs text-muted-foreground">Chaque table a un lien menu à imprimer en QR code : les clients commandent directement depuis leur table.</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {data?.tables.map((tb) => (
              <div key={tb.id} className="relative rounded-lg border bg-background p-2 text-center">
                <p className="font-semibold">{tb.label}</p><p className="text-xs text-muted-foreground">{tb.seats} places</p>
                <a className="text-xs text-primary" target="_blank" rel="noreferrer" href={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(`${location.origin}/s/${tenant.slug}?table=${tb.label}`)}`}>QR</a>
                <button className="absolute right-1 top-1 text-muted-foreground" onClick={async () => { await db.from("dining_tables").delete().eq("id", tb.id); refresh(); }} aria-label="Supprimer"><Trash2 className="h-3 w-3" /></button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2"><Input placeholder="T5" value={label} onChange={(e) => setLabel(e.target.value)} /><Input type="number" className="w-20" value={seats} min={1} onChange={(e) => setSeats(Number(e.target.value))} /><Button onClick={addTable}>+</Button></div>
        </section>
      </div>
    </>
  );
}
