import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { GraduationCap, Lock, Loader2, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { weightedAverage, mention } from "@/lib/deliberation";
import { buildTuitionSummary } from "@/lib/tuition";

export const Route = createFileRoute("/portail/$slug")({
  head: () => ({ meta: [
    { title: "Espace parents & élèves — ElooGo" },
    { name: "description", content: "Consultez les notes, moyennes et paiements de scolarité en toute sécurité." },
    { property: "og:title", content: "Espace parents & élèves" },
    { property: "og:description", content: "Notes, moyennes et scolarité en ligne." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: Portal,
});

type Data = { school: string; currency: string; student: { name: string; matricule: string; class: string | null }; grades: { subject: string; score: string; coef: string; term: string }[]; fees: { term: string; amount: number | null; status: string | null; date: string; method?: string | null; receipt_no?: string | null; charge_id?: string | null }[]; charges: { id: string; term: string; amount_due: number | null; status: string | null; due_date: string | null; notes?: string | null }[] };

function Portal() {
  const { slug } = Route.useParams();
  const [mat, setMat] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [data, setData] = useState<Data | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const { data: d, error } = await (supabase.rpc as any)("get_student_portal", {
        p_slug: slug.trim().toLowerCase(),
        p_matricule: mat.trim(),
        p_code: code.trim(),
      });
      if (error) {
        console.error("Erreur portail scolaire :", error);
        setErr("Le portail est temporairement indisponible. Vérifiez votre connexion et réessayez.");
        return;
      }
      if (!d) {
        setErr("Matricule ou code d'accès incorrect. Le code vous est remis par l'établissement.");
        return;
      }
      setData(d as Data);
    } catch (error) {
      console.error("Erreur de connexion au portail scolaire :", error);
      setErr("Impossible de charger votre espace pour le moment. Réessayez dans un instant.");
    } finally {
      setBusy(false);
    }
  }

  if (!data) return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <form onSubmit={submit} className="w-full max-w-md animate-rise rounded-2xl border bg-card p-6 shadow-soft sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-foreground text-background"><GraduationCap className="h-7 w-7" /></div>
        <h1 className="mt-4 text-center text-2xl font-semibold">Espace parents & élèves</h1>
        <p className="mt-1 text-center text-sm text-muted-foreground">Saisissez le matricule et le code d'accès remis par l'établissement.</p>
        <div className="mt-6 grid gap-4">
          <div className="grid gap-1.5"><Label htmlFor="mat">Matricule de l'élève</Label><Input id="mat" required maxLength={60} value={mat} onChange={(e) => setMat(e.target.value)} placeholder="Ex : MAT-2026-001" /></div>
          <div className="grid gap-1.5"><Label htmlFor="code">Code d'accès</Label><Input id="code" type="password" required minLength={6} maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code confidentiel" /></div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <Button type="submit" disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}Accéder</Button>
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground"><Link to="/s/$slug" params={{ slug }} className="underline-offset-4 hover:underline">Retour au site de l'établissement</Link></p>
      </form>
    </main>
  );

  const tuition = buildTuitionSummary(data.charges ?? [], data.fees ?? [], new Date());
  const money = (amount: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: data.currency || "XOF", maximumFractionDigits: 0 }).format(amount);
  const terms = [...new Set(data.grades.map((g) => g.term).filter(Boolean))];
  const rows = (t: string) => data.grades.filter((g) => g.term === t).map((g) => ({ ...g, s: Number(g.score), c: Number(g.coef) || 1 }));
  return (
    <main className="mx-auto min-h-screen max-w-4xl p-4 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-pink">{data.school}</p><h1 className="mt-1 break-words text-2xl font-semibold">{data.student.name}</h1><p className="text-sm text-muted-foreground">Matricule {data.student.matricule}{data.student.class ? ` · ${data.student.class}` : ""}</p></div>
        <Button variant="outline" onClick={() => { setData(null); setCode(""); }}><LogOut className="mr-2 h-4 w-4" />Quitter</Button>
      </div>
      {terms.length === 0 && <p className="mt-8 rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">Aucune note publiée pour le moment.</p>}
      {terms.map((t) => { const r = rows(t); const avg = weightedAverage(r.map((x) => ({ score: x.s, coef: x.c }))); return (
        <section key={t} className="mt-6 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t}</h2><p className="text-sm">Moyenne : <b>{avg?.toFixed(2) ?? "—"}/20</b> · {mention(avg)}</p></div>
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[360px] text-sm"><thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="py-2">Matière</th><th>Note</th><th>Coef.</th></tr></thead><tbody className="divide-y">{r.map((x, i) => <tr key={i}><td className="py-2">{x.subject || "—"}</td><td className="tabular-nums">{Number.isFinite(x.s) ? x.s : "—"}/20</td><td>{x.c}</td></tr>)}</tbody></table></div>
        </section>); })}
      <section className="mt-6 space-y-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
        <div><h2 className="font-semibold">Scolarité & paiements</h2><p className="mt-1 text-sm text-muted-foreground">Suivez les échéances, les versements enregistrés et le solde restant.</p></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Total dû</p><p className="mt-1 text-lg font-semibold">{money(tuition.totalDue)}</p></div>
          <div className="rounded-xl bg-muted/40 p-3"><p className="text-xs text-muted-foreground">Total versé</p><p className="mt-1 text-lg font-semibold">{money(tuition.totalPaid)}</p></div>
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-3"><p className="text-xs text-muted-foreground">Solde des échéances</p><p className="mt-1 text-lg font-semibold">{money(tuition.totalBalance)}</p></div>
        </div>
        <div>
          <h3 className="font-medium">Échéances de scolarité</h3>
          {tuition.rows.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Aucune échéance n'a encore été publiée par l'établissement.</p> : (
            <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="py-2">Rubrique</th><th>Limite</th><th className="text-right">Dû</th><th className="text-right">Versé</th><th className="text-right">Solde</th><th>État</th></tr></thead><tbody className="divide-y">{tuition.rows.map((row) => <tr key={row.id}><td className="py-2">{row.term}</td><td>{row.due_date ? new Date(row.due_date).toLocaleDateString("fr-FR") : "—"}</td><td className="text-right tabular-nums">{money(Number(row.amount_due) || 0)}</td><td className="text-right tabular-nums">{money(row.paid)}</td><td className="text-right tabular-nums font-semibold">{money(row.balance)}</td><td><span className={`rounded-full px-2 py-1 text-xs font-medium ${row.computed_status === "Payé" ? "bg-success/10 text-success" : row.computed_status === "En retard" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}>{row.computed_status}</span></td></tr>)}</tbody></table></div>
          )}
        </div>
        <div>
          <h3 className="font-medium">Historique des versements</h3>
          {data.fees.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Aucun versement enregistré.</p> : <ul className="mt-2 divide-y text-sm">{data.fees.map((f, i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-2"><span>{f.term}{f.receipt_no ? <span className="block text-xs text-muted-foreground">Reçu : {f.receipt_no}</span> : null}<span className="block text-xs text-muted-foreground">{f.method ?? "Moyen non précisé"} · {f.date ? new Date(f.date).toLocaleDateString("fr-FR") : ""}</span></span><span className="font-medium">{money(Number(f.amount) || 0)} · {f.status ?? "—"}</span></li>)}</ul>}
          {tuition.unallocatedPayments > 0 && <p className="mt-3 rounded-lg bg-warning/10 p-3 text-xs text-warning">{tuition.unallocatedPayments} versement(s) ne sont pas reliés à une échéance précise. L'établissement peut les affecter dans le back-office pour calculer le solde exact.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Le paiement en ligne des frais n'est pas encore activé : les règlements se font auprès de l'établissement, qui enregistre les reçus dans votre espace.</p>
      </section>
    </main>
  );
}
