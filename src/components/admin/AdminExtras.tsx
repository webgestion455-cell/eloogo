import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db, friendlyError } from "@/lib/db";
import { REGIONS, type PlanPrice } from "@/lib/pricing";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/** Super Admin: per-region prices for every plan. */
export function RegionalPrices() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["plan_prices"], queryFn: async () => ((await db.from("plan_prices").select("*").order("plan_code")).data ?? []) as PlanPrice[] });
  async function save(p: PlanPrice, k: "monthly" | "yearly", v: number) {
    const { error } = await db.from("plan_prices").update({ [k]: v }).eq("plan_code", p.plan_code).eq("region", p.region);
    if (error) toast.error(friendlyError(error)); else { toast.success("Prix enregistré"); qc.invalidateQueries({ queryKey: ["plan_prices"] }); }
  }
  const plans = [...new Set((data ?? []).map((p) => p.plan_code))];
  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted-foreground">Le visiteur voit automatiquement les prix de sa région (il peut en changer). L'annuel est conseillé à 10 × le mensuel.</p>
      {plans.map((code) => (
        <div key={code} className="rounded-2xl border bg-background p-5">
          <p className="font-semibold capitalize">{code}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {REGIONS.map((r) => { const p = data!.find((x) => x.plan_code === code && x.region === r.id); if (!p) return null; return (
              <div key={r.id} className="space-y-2 rounded-xl border p-3"><p className="text-xs font-semibold">{r.label}</p>
                <Label className="text-xs">Mensuel ({p.currency})<Input type="number" min={0} defaultValue={p.monthly} onBlur={(e) => save(p, "monthly", Number(e.target.value))} /></Label>
                <Label className="text-xs">Annuel ({p.currency})<Input type="number" min={0} defaultValue={p.yearly} onBlur={(e) => save(p, "yearly", Number(e.target.value))} /></Label>
              </div>); })}
          </div>
        </div>
      ))}
    </div>
  );
}

type Tpl = { key: string; name: string; theme: { primary?: string; accent?: string; font?: string }; active: boolean };

/** Super Admin: edit site templates (colours, font, availability) with a live preview. */
export function TemplateEditor() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["site_templates"], queryFn: async () => ((await db.from("site_templates").select("*").order("name")).data ?? []) as Tpl[] });
  const [nk, setNk] = useState({ key: "", name: "" });
  async function upd(t: Tpl, patch: Partial<Tpl>) {
    const { error } = await db.from("site_templates").update({ ...patch, updated_at: new Date().toISOString() }).eq("key", t.key);
    if (error) toast.error(friendlyError(error)); else qc.invalidateQueries({ queryKey: ["site_templates"] });
  }
  async function add() {
    const key = nk.key.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (!key || !nk.name.trim()) return toast.error("Clé et nom obligatoires.");
    const { error } = await db.from("site_templates").insert({ key, name: nk.name.trim(), theme: { primary: "#111111", accent: "#ec4899", font: "sans" } });
    if (error) return toast.error(friendlyError(error));
    setNk({ key: "", name: "" }); qc.invalidateQueries({ queryKey: ["site_templates"] });
  }
  return (
    <div className="mt-4 space-y-4">
      <div className="grid gap-2 rounded-2xl border bg-background p-4 sm:grid-cols-[1fr_1fr_auto]">
        <Input placeholder="Identifiant (ex. corail)" value={nk.key} onChange={(e) => setNk({ ...nk, key: e.target.value })} />
        <Input placeholder="Nom affiché (ex. Corail)" value={nk.name} onChange={(e) => setNk({ ...nk, name: e.target.value })} />
        <Button onClick={add}>Ajouter un modèle</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((t) => (
          <div key={t.key} className="overflow-hidden rounded-2xl border bg-background">
            <div className="relative h-32 overflow-hidden" style={{ background: t.theme.primary }}>
              <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full opacity-80 blur-xl" style={{ background: t.theme.accent }} />
              <div className="absolute bottom-3 left-4 space-y-1.5"><div className="h-2.5 w-28 rounded bg-white/90" /><div className="h-2 w-20 rounded bg-white/50" /><div className="mt-2 h-5 w-16 rounded-full" style={{ background: t.theme.accent }} /></div>
            </div>
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between"><Input defaultValue={t.name} onBlur={(e) => upd(t, { name: e.target.value })} className="max-w-[60%] font-semibold" />
                <label className="flex items-center gap-2 text-xs">Actif<Switch checked={t.active} onCheckedChange={(v) => upd(t, { active: v })} /></label></div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label>Couleur principale<input type="color" defaultValue={t.theme.primary} onBlur={(e) => upd(t, { theme: { ...t.theme, primary: e.target.value } })} className="mt-1 h-9 w-full cursor-pointer rounded border" /></label>
                <label>Couleur d'accent<input type="color" defaultValue={t.theme.accent} onBlur={(e) => upd(t, { theme: { ...t.theme, accent: e.target.value } })} className="mt-1 h-9 w-full cursor-pointer rounded border" /></label>
              </div>
              <p className="text-[11px] text-muted-foreground">Identifiant : {t.key}. Les entreprises choisissent parmi les modèles actifs.</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
