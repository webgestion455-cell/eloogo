import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Printer, Link2 } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden, Pill } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { deliberate, type GradeRow } from "@/lib/deliberation";

export const Route = createFileRoute("/_authenticated/app/$slug/deliberation")({
  head: () => ({ meta: [{ title: "Délibérations — ElooGo" }, { name: "description", content: "Moyennes pondérées, rangs, mentions et procès-verbal de délibération." }, { property: "og:title", content: "Délibérations — ElooGo" }, { property: "og:description", content: "Conseil de classe et PV." }] }),
  component: Deliberation,
});

type Rec = { id: string; title: string; data: Record<string, unknown> };

function Deliberation() {
  const { tenant, can } = useTenant();
  const { data } = useQuery({
    queryKey: ["delib", tenant.id],
    queryFn: async () => {
      const [g, s, cl] = await Promise.all([
        db.from("records").select("id, title, data").eq("tenant_id", tenant.id).eq("kind", "grade").limit(10000),
        db.from("records").select("id, title, data").eq("tenant_id", tenant.id).eq("kind", "student").limit(5000),
        db.from("records").select("id, title").eq("tenant_id", tenant.id).eq("kind", "class").limit(2000),
      ]);
      return {
        grades: (g.data ?? []) as Rec[],
        students: (s.data ?? []) as Rec[],
        classes: (cl.data ?? []) as { id: string; title: string }[],
      };
    },
  });
  const classById = useMemo(() => new Map((data?.classes ?? []).map((c) => [c.id, c.title])), [data]);
  const classes = useMemo(() => [...new Set((data?.students ?? []).map((s) => String(s.data.class ?? "")).filter((id) => classById.has(id)))].sort((a, b) => (classById.get(a) ?? a).localeCompare(classById.get(b) ?? b, "fr")), [data, classById]);
  const terms = useMemo(() => [...new Set((data?.grades ?? []).map((g) => String(g.data.term ?? "")).filter(Boolean))].sort(), [data]);
  const [cls, setCls] = useState("");
  const [term, setTerm] = useState("");
  const [pass, setPass] = useState(10);
  const activeTerm = term || terms[0] || "Année";
  const activeClass = cls || classes[0] || "";

  const results = useMemo(() => {
    if (!data) return [];
    // Notes stockent l'ID de l'élève dans records.title (champ de référence), pas son nom.
    // Relier les notes par ID évite des délibérations vides ou attribuées au mauvais élève.
    const studentsById = new Map(data.students.map((s) => [s.id, s]));
    const eligibleIds = new Set(data.students
      .filter((s) => !activeClass || String(s.data.class ?? "") === activeClass)
      .map((s) => s.id));
    const rows: GradeRow[] = data.grades
      .filter((g) => eligibleIds.has(g.title) && studentsById.has(g.title))
      .map((g) => ({
        student: studentsById.get(g.title)!.title,
        subject: String(g.data.subject ?? "Général"),
        score: Number(g.data.score),
        coef: Number(g.data.coef ?? 1) || 1,
        term: String(g.data.term ?? ""),
      }));
    return deliberate(rows, activeTerm, pass);
  }, [data, activeClass, activeTerm, pass]);
  const subjects = [...new Set(results.flatMap((r) => Object.keys(r.subjects)))].sort();
  const admitted = results.filter((r) => r.decision === "Admis(e)").length;
  const classAvg = results.length ? (results.reduce((s, r) => s + (r.average ?? 0), 0) / results.length).toFixed(2) : "—";

  if (!can("rec.deliberation")) return <Forbidden />;
  const portal = typeof window !== "undefined" ? `${window.location.origin}/portail/${tenant.slug}` : `/portail/${tenant.slug}`;
  const sel = "h-10 min-w-0 rounded-md border bg-background px-3 text-sm";

  return (
    <>
      <PageHeader title="Délibérations" desc="Moyennes pondérées par coefficient, rangs, mentions et décisions du conseil de classe."
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText(portal); toast.success("Lien du portail parents copié"); }}><Link2 className="mr-2 h-4 w-4" />Portail parents</Button>
          <Button onClick={() => window.print()} disabled={!results.length}><Printer className="mr-2 h-4 w-4" />Imprimer le PV</Button>
        </div>} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3 print:hidden">
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Classe</span><select className={sel} value={activeClass} onChange={(e) => setCls(e.target.value)}>{classes.length === 0 && <option value="">Toutes</option>}{classes.map((c) => <option key={c} value={c}>{classById.get(c) ?? c}</option>)}</select></label>
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Période</span><select className={sel} value={activeTerm} onChange={(e) => setTerm(e.target.value)}>{terms.map((t) => <option key={t}>{t}</option>)}<option>Année</option></select></label>
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Moyenne d'admission (/20)</span><input type="number" min={0} max={20} step={0.5} className={sel} value={pass} onChange={(e) => setPass(Math.min(20, Math.max(0, Number(e.target.value) || 0)))} /></label>
      </div>
      <div className="hidden print:block"><h1 className="text-xl font-bold">Procès-verbal de délibération — {tenant.name}</h1><p className="text-sm">Classe : {(activeClass && classById.get(activeClass)) || "Toutes"} · Période : {activeTerm} · Moyenne d'admission : {pass}/20 · Édité le {new Date().toLocaleDateString("fr-FR")}</p></div>
      <div className="mb-4 grid grid-cols-3 gap-3">
        <div className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">Élèves classés</p><p className="text-2xl font-semibold">{results.length}</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">Admis</p><p className="text-2xl font-semibold">{admitted}</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">Moyenne de classe</p><p className="text-2xl font-semibold">{classAvg}</p></div>
      </div>
      {results.length === 0 ? (
        <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">Aucune note pour cette classe et cette période. Saisissez les notes (avec matière, période et coefficient) dans « Notes & Bulletins ».</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Rang</th><th className="p-3">Élève</th>{subjects.map((s) => <th key={s} className="p-3">{s}</th>)}<th className="p-3">Moyenne</th><th className="p-3">Mention</th><th className="p-3">Décision</th></tr></thead>
            <tbody className="divide-y">
              {results.map((r) => (
                <tr key={r.student}>
                  <td className="p-3 font-semibold">{r.rank === 1 ? "1er" : `${r.rank}e`}</td>
                  <td className="p-3 font-medium">{r.student}</td>
                  {subjects.map((s) => <td key={s} className="p-3 tabular-nums">{r.subjects[s]?.toFixed(2) ?? "—"}</td>)}
                  <td className="p-3 font-semibold tabular-nums">{r.average?.toFixed(2)}</td>
                  <td className="p-3">{r.mention}</td>
                  <td className="p-3"><Pill tone={r.decision === "Admis(e)" ? "confirmed" : "cancelled"}>{r.decision}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-10 hidden grid-cols-2 gap-10 text-sm print:grid"><p>Le Directeur / La Directrice<br /><br />Signature</p><p>Le professeur principal<br /><br />Signature</p></div>
    </>
  );
}
