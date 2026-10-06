import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2, Star } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/_authenticated/app/$slug/marketing")({
  head: () => ({ meta: [{ title: "Promos & avis — Vitrelo" }, { name: "description", content: "Codes promo et avis clients." }, { property: "og:title", content: "Promos & avis — Vitrelo" }, { property: "og:description", content: "Codes promo et avis." }] }),
  component: Marketing,
});

function Marketing() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [p, setP] = useState({ code: "", percent: 10, max_uses: "" });
  const { data } = useQuery({
    queryKey: ["mkt", tenant.id],
    queryFn: async () => {
      const [a, b] = await Promise.all([
        db.from("promo_codes").select("*").eq("tenant_id", tenant.id),
        db.from("reviews").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false }),
      ]);
      return { promos: a.data ?? [], reviews: b.data ?? [] };
    },
  });
  if (!can("marketing.manage")) return <Forbidden />;
  const refresh = () => qc.invalidateQueries({ queryKey: ["mkt", tenant.id] });
  async function add() {
    if (!p.code.trim()) return;
    const { error } = await db.from("promo_codes").insert({ tenant_id: tenant.id, code: p.code.trim().toUpperCase(), percent: p.percent, max_uses: p.max_uses ? Number(p.max_uses) : null });
    if (error) return toast.error(friendlyError(error));
    setP({ code: "", percent: 10, max_uses: "" }); refresh();
  }
  return (
    <>
      <PageHeader title="Promos & avis" />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-semibold text-foreground">Codes promo</h2>
          <ul className="mt-3 divide-y text-sm">
            {data?.promos.map((x) => (
              <li key={x.id} className="flex items-center justify-between py-2"><span className="font-mono font-semibold">{x.code} <span className="font-sans font-normal text-muted-foreground">-{x.percent}% · {x.uses}{x.max_uses ? `/${x.max_uses}` : ""} utilisations</span></span>
                <span className="flex items-center gap-2"><Switch checked={x.active} onCheckedChange={async (v) => { await db.from("promo_codes").update({ active: v }).eq("id", x.id); refresh(); }} /><button onClick={async () => { await db.from("promo_codes").delete().eq("id", x.id); refresh(); }} aria-label="Supprimer"><Trash2 className="h-4 w-4" /></button></span></li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-[1fr_70px_90px_auto] gap-2">
            <Input placeholder="BIENVENUE" value={p.code} onChange={(e) => setP({ ...p, code: e.target.value })} />
            <Input type="number" min={1} max={100} value={p.percent} onChange={(e) => setP({ ...p, percent: Number(e.target.value) })} />
            <Input placeholder="Max" value={p.max_uses} onChange={(e) => setP({ ...p, max_uses: e.target.value })} />
            <Button onClick={add}>+</Button>
          </div>
        </section>
        <section className="rounded-xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-semibold text-foreground">Avis clients</h2>
          <p className="text-xs text-muted-foreground">Seuls les avis approuvés apparaissent sur votre site.</p>
          <ul className="mt-3 divide-y text-sm">
            {data?.reviews.length === 0 && <li className="py-4 text-muted-foreground">Aucun avis pour l'instant.</li>}
            {data?.reviews.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-center justify-between"><span className="font-medium">{r.author} <span className="inline-flex text-brass">{Array.from({ length: r.rating }).map((_, i) => <Star key={i} className="h-3 w-3 fill-current" />)}</span></span>
                  <span className="flex items-center gap-2 text-xs">{r.approved ? "Publié" : "En attente"}<Switch checked={r.approved} onCheckedChange={async (v) => { await db.from("reviews").update({ approved: v }).eq("id", r.id); refresh(); }} /></span></div>
                <p className="mt-1 text-muted-foreground">{r.comment}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
