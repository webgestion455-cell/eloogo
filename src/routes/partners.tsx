import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, Banknote, BarChart3, CheckCircle2, Copy, Gift, Handshake, Link2, LoaderCircle, ShieldCheck, Sparkles, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/partners")({
  head: () => ({ meta: [
    { title: "ElooGo Partners — Développez votre réseau" },
    { name: "description", content: "Rejoignez le programme ElooGo Partners et développez votre réseau grâce à l'affiliation et au parrainage." },
  ] }),
  component: PartnersPage,
});

type Partner = { id: string; code: string; status: "pending" | "approved" | "rejected" | "suspended"; partner_type: "affiliate" | "referrer" | "commercial"; created_at: string };
type Commission = { id: string; amount: number; currency: string; status: string; created_at: string };

function PartnersPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [partner, setPartner] = useState<Partner | null>(null);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Partner["partner_type"]>("affiliate");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      if (!active) return;
      setUserId(auth.user?.id ?? null);
      if (auth.user) {
        setEmail(auth.user.email ?? "");
        const { data, error: queryError } = await supabase.from("partner_profiles").select("id,code,status,partner_type,created_at").eq("user_id", auth.user.id).maybeSingle();
        if (queryError) setError("Impossible de charger votre espace partenaire. Vérifiez que le programme est activé et réessayez.");
        if (data) {
          setPartner(data as Partner);
          const { data: rows } = await supabase.from("partner_commissions").select("id,amount,currency,status,created_at").eq("partner_id", data.id).order("created_at", { ascending: false }).limit(10);
          if (active && rows) setCommissions(rows as Commission[]);
        }
      }
      if (active) setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, []);

  const totals = useMemo(() => commissions.reduce((acc, item) => {
    const value = Number(item.amount) || 0;
    if (item.status === "approved" || item.status === "available") acc.available += value;
    if (item.status === "pending") acc.pending += value;
    if (item.status === "paid") acc.paid += value;
    return acc;
  }, { available: 0, pending: 0, paid: 0 }), [commissions]);

  async function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) { window.location.href = "/auth?mode=signup&next=%2Fpartners"; return; }
    if (!name.trim() || !email.trim()) { toast.error("Renseignez votre nom et votre e-mail."); return; }
    setSubmitting(true);
    setError(null);
    const code = `eloogo-${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const { data, error: insertError } = await supabase.from("partner_profiles").insert({
      user_id: userId, display_name: name.trim(), contact_email: email.trim().toLowerCase(), partner_type: kind, code, status: "pending",
    }).select("id,code,status,partner_type,created_at").single();
    setSubmitting(false);
    if (insertError) {
      if (insertError.code === "23505") { toast.error("Une candidature existe déjà pour ce compte."); return; }
      setError("La candidature n'a pas pu être envoyée. Réessayez dans quelques instants.");
      return;
    }
    setPartner(data as Partner);
    toast.success("Candidature envoyée. Elle sera examinée par l'équipe ElooGo.");
  }

  async function copyLink() {
    if (!partner) return;
    const url = `${window.location.origin}/auth?mode=signup&ref=${encodeURIComponent(partner.code)}`;
    try { await navigator.clipboard.writeText(url); toast.success("Lien copié dans le presse-papiers."); }
    catch { toast.error("Impossible de copier le lien depuis ce navigateur."); }
  }

  return <main className="min-h-screen bg-background text-foreground">
    <header className="border-b bg-background/90 backdrop-blur"><div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
      <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight"><span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground"><Handshake className="size-5" /></span><span>ElooGo <span className="text-primary">Partners</span></span></Link>
      <div className="flex items-center gap-3"><Link to="/" className="hidden text-sm text-muted-foreground hover:text-foreground sm:inline">Retour à ElooGo</Link><Button asChild size="sm" variant="outline"><Link to="/auth">{userId ? "Mon compte" : "Connexion"}</Link></Button></div>
    </div></header>
    <section className="relative overflow-hidden border-b"><div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/.16),transparent_55%)]" />
      <div className="relative mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_.9fr] lg:px-8 lg:py-24">
        <div className="flex flex-col justify-center"><div className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border bg-background/80 px-3 py-1.5 text-xs font-medium"><Sparkles className="size-3.5 text-primary" /> Le programme partenaire ElooGo</div>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">Faisons grandir les entreprises, <span className="text-primary">ensemble.</span></h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">Recommandez ElooGo, accompagnez les entreprises dans leur transformation numérique et suivez vos résultats depuis un espace partenaire clair et sécurisé.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Button size="lg" onClick={() => document.getElementById("apply")?.scrollIntoView({ behavior: "smooth" })}>Rejoindre le programme <ArrowRight className="ml-2 size-4" /></Button><Button asChild size="lg" variant="outline"><Link to="/fonctionnalites">Découvrir ElooGo</Link></Button></div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-muted-foreground"><span className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /> Suivi transparent</span><span className="flex items-center gap-2"><BarChart3 className="size-4 text-primary" /> Statistiques claires</span><span className="flex items-center gap-2"><Wallet className="size-4 text-primary" /> Versements contrôlés</span></div>
        </div>
        <Card className="overflow-hidden rounded-3xl border-primary/15 bg-card/90 shadow-xl shadow-primary/5"><CardHeader className="border-b bg-muted/30 pb-5"><div className="flex items-center justify-between"><div><CardDescription>Votre espace partenaire</CardDescription><CardTitle className="mt-1 text-2xl">Un partenariat qui compte</CardTitle></div><span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary"><BarChart3 className="size-6" /></span></div></CardHeader>
          <CardContent className="space-y-4 p-5 sm:p-6">{[{icon:Link2,title:"Votre lien de recommandation",desc:"Un lien unique pour attribuer les inscriptions."},{icon:Users,title:"Votre réseau",desc:"Suivez les entreprises qui rejoignent ElooGo."},{icon:Banknote,title:"Vos commissions",desc:"Consultez les montants en attente et validés."}].map(item=><div key={item.title} className="flex gap-4 rounded-2xl border p-4"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><item.icon className="size-5" /></span><div><h3 className="font-medium">{item.title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{item.desc}</p></div></div>)}<p className="rounded-xl bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">Les candidatures sont vérifiées avant activation. Les commissions sont calculées sur les paiements éligibles confirmés, conformément aux règles du programme.</p></CardContent>
        </Card>
      </div>
    </section>
    <section className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">{[{n:"01",icon:Gift,title:"Affilié",desc:"Recommandez ElooGo à votre audience et partagez votre lien."},{n:"02",icon:Users,title:"Parrain",desc:"Aidez des entreprises à démarrer et faites-leur découvrir les bons outils."},{n:"03",icon:Handshake,title:"Partenaire commercial",desc:"Accompagnez les entreprises et construisez une relation durable avec ElooGo."}].map(x=><Card key={x.n} className="rounded-2xl transition hover:-translate-y-1 hover:shadow-lg"><CardContent className="p-6"><div className="flex items-center justify-between"><span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><x.icon className="size-5" /></span><span className="text-sm font-semibold text-muted-foreground">{x.n}</span></div><h2 className="mt-5 text-lg font-semibold">{x.title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{x.desc}</p></CardContent></Card>)}</section>
    <section id="apply" className="mx-auto max-w-7xl scroll-mt-8 px-4 pb-16 sm:px-6 lg:px-8">
      {loading ? <div className="flex justify-center py-16"><LoaderCircle className="size-6 animate-spin text-primary" /></div> : partner ? <Card className="mx-auto max-w-3xl rounded-3xl"><CardHeader><div className="flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">{partner.status === "approved" ? <BadgeCheck className="size-6" /> : <ShieldCheck className="size-6" />}</span><div><CardTitle className="text-2xl">Votre espace partenaire</CardTitle><CardDescription>Statut : {partner.status === "approved" ? "Partenaire activé" : partner.status === "rejected" ? "Candidature refusée" : partner.status === "suspended" ? "Compte suspendu" : "Candidature en cours de vérification"}</CardDescription></div></div></CardHeader><CardContent className="space-y-6">
        {partner.status === "approved" ? <><div className="grid gap-3 sm:grid-cols-3">{[{label:"Commissions validées",value:totals.available},{label:"En attente",value:totals.pending},{label:"Déjà versées",value:totals.paid}].map(x=><div key={x.label} className="rounded-2xl border p-4"><p className="text-sm text-muted-foreground">{x.label}</p><p className="mt-2 text-2xl font-semibold">{x.value.toLocaleString("fr-FR",{maximumFractionDigits:2})}</p></div>)}</div><div className="rounded-2xl border p-4"><Label>Votre lien de recommandation</Label><div className="mt-2 flex flex-col gap-2 sm:flex-row"><Input readOnly value={`${typeof window !== "undefined" ? window.location.origin : "https://eloogo.app"}/auth?mode=signup&ref=${partner.code}`} /><Button onClick={copyLink}><Copy className="mr-2 size-4" /> Copier</Button></div><p className="mt-2 text-xs text-muted-foreground">Code partenaire : {partner.code}</p></div><div><h3 className="mb-3 font-semibold">Activité récente</h3>{commissions.length ? <div className="space-y-2">{commissions.map(c=><div key={c.id} className="flex items-center justify-between rounded-xl border p-3"><div><p className="text-sm font-medium">{new Date(c.created_at).toLocaleDateString("fr-FR")}</p><p className="text-xs text-muted-foreground">{c.status === "paid" ? "Versée" : c.status === "pending" ? "En attente" : c.status === "available" || c.status === "approved" ? "Validée" : c.status}</p></div><span className="font-semibold">{Number(c.amount).toLocaleString("fr-FR",{maximumFractionDigits:2})} {c.currency}</span></div>)}</div> : <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">Vos commissions apparaîtront ici après les premières conversions éligibles.</p>}</div></> : <div className="rounded-2xl bg-muted/40 p-4 text-sm leading-6 text-muted-foreground">Votre demande a bien été enregistrée. L’accès aux liens actifs et aux commissions sera disponible après validation par l’équipe ElooGo.</div>}
      </CardContent></Card> : <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[.8fr_1.2fr]"><div className="pt-2"><p className="text-sm font-medium text-primary">Rejoignez-nous</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Devenez partenaire ElooGo</h2><p className="mt-4 leading-7 text-muted-foreground">Dites-nous qui vous êtes et comment vous souhaitez collaborer. Après vérification, vous pourrez accéder à votre lien et au suivi des performances.</p><div className="mt-6 space-y-3 text-sm text-muted-foreground"><p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> Candidature simple et gratuite</p><p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> Règles et taux configurables</p><p className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> Validation avant accès aux commissions</p></div></div><Card className="rounded-3xl"><CardHeader><CardTitle>Demande de partenariat</CardTitle><CardDescription>{userId ? "Complétez votre profil pour envoyer votre demande." : "Connectez-vous ou créez un compte ElooGo pour candidater."}</CardDescription></CardHeader><CardContent><form className="space-y-5" onSubmit={apply}><div className="space-y-2"><Label htmlFor="partner-name">Nom complet ou organisation</Label><Input id="partner-name" value={name} onChange={e=>setName(e.target.value)} placeholder="Votre nom ou entreprise" required /></div><div className="space-y-2"><Label htmlFor="partner-email">E-mail de contact</Label><Input id="partner-email" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="vous@exemple.com" required /></div><div className="space-y-2"><Label htmlFor="partner-kind">Type de partenariat</Label><select id="partner-kind" value={kind} onChange={e=>setKind(e.target.value as Partner["partner_type"])} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option value="affiliate">Affilié — recommandation et audience</option><option value="referrer">Parrain — recommandation directe</option><option value="commercial">Partenaire commercial — accompagnement des entreprises</option></select></div>{error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}<Button type="submit" size="lg" disabled={submitting} className="w-full">{submitting ? <><LoaderCircle className="mr-2 size-4 animate-spin" /> Envoi en cours…</> : <>Envoyer ma candidature <ArrowRight className="ml-2 size-4" /></>}</Button><p className="text-xs leading-5 text-muted-foreground">En envoyant cette demande, vous acceptez que l’équipe ElooGo utilise ces informations pour examiner votre candidature. Les conditions détaillées du programme seront présentées avant activation.</p></form></CardContent></Card></div>}
    </section>
    <footer className="border-t"><div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"><span>© {new Date().getFullYear()} ElooGo Partners</span><span>Un partenariat fondé sur la confiance et la transparence.</span></div></footer>
  </main>;
}
