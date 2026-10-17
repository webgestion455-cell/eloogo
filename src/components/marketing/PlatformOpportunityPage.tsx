import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BriefcaseBusiness, Building2, CheckCircle2, Handshake, Loader2, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { db } from "@/lib/db";

type OpportunityKind = "career" | "partnership";
type FormState = { name: string; email: string; phone: string; organization: string; role: string; experience: string; cvUrl: string; message: string; website: string; consent: boolean };
const emptyForm: FormState = { name: "", email: "", phone: "", organization: "", role: "", experience: "", cvUrl: "", message: "", website: "", consent: false };

export function PlatformOpportunityPage({ kind }: { kind: OpportunityKind }) {
  const career = kind === "career";
  const [form, setForm] = useState<FormState>({ ...emptyForm });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const update = (key: keyof FormState, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.consent) { toast.error("Veuillez accepter que l’équipe ElooGo vous recontacte."); return; }
    if (form.message.trim().length < 20) { toast.error("Ajoutez quelques détails à votre message (20 caractères minimum)."); return; }
    setBusy(true);
    const { error } = await db.rpc("submit_platform_opportunity", {
      p_kind: kind, p_name: form.name, p_email: form.email, p_phone: form.phone || null,
      p_organization: form.organization || null, p_role: form.role || null,
      p_experience: form.experience || null, p_cv_url: form.cvUrl || null,
      p_message: form.message, p_website: form.website,
    });
    setBusy(false);
    if (error) {
      const message = error.message.includes("rate_limited") ? "Vous avez déjà envoyé plusieurs demandes récemment. Réessayez plus tard."
        : error.message.includes("invalid_email") ? "Vérifiez votre adresse e-mail."
        : error.message.includes("invalid_cv_url") ? "Le lien du CV doit être une adresse HTTPS valide."
        : error.message.includes("invalid_message") ? "Le message doit contenir entre 20 et 6 000 caractères."
        : "L’envoi n’a pas abouti. Vérifiez les champs et réessayez.";
      toast.error(message);
      return;
    }
    setDone(true);
  }

  return (
    <MarketingLayout>
      <PageHero eyebrow={career ? "Carrières ElooGo" : "Écosystème ElooGo"} title={career ? "Faites grandir l’expérience client avec nous." : "Construisons quelque chose d’utile, ensemble."} text={career ? "Rejoignez une équipe qui conçoit des outils numériques accessibles aux entreprises. Présentez votre parcours, vos compétences et le rôle qui vous intéresse." : "Technologie, distribution, intégration, formation ou développement commercial : partagez votre proposition de partenariat avec notre équipe."} />
      <section className="mx-auto grid max-w-6xl gap-8 px-5 pb-20 md:grid-cols-[0.9fr_1.1fr]">
        <Reveal className="space-y-4">
          <div className="rounded-3xl border bg-card p-7 shadow-soft">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">{career ? <BriefcaseBusiness className="h-6 w-6" /> : <Handshake className="h-6 w-6" />}</span>
            <h2 className="mt-5 text-xl font-semibold">{career ? "Une candidature, un vrai parcours" : "Un partenariat clair et utile"}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{career ? "Décrivez votre expérience, le poste visé et vos disponibilités. Notre équipe examine chaque dossier avec attention." : "Expliquez la valeur pour les entreprises, votre zone d’intervention et les prochaines étapes que vous imaginez."}</p>
            <div className="mt-6 space-y-4 text-sm">
              <p className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>Vos informations sont accessibles uniquement aux administrateurs autorisés.</span></p>
              <p className="flex items-start gap-3"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>Un membre de l’équipe vous recontactera si votre profil correspond aux besoins.</span></p>
              <p className="flex items-start gap-3"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>Un formulaire simple, pensé pour téléphone, tablette et ordinateur.</span></p>
            </div>
            <div className="mt-7 rounded-2xl bg-muted/60 p-4 text-sm"><p className="font-medium">Vous avez une question générale ?</p><Link to="/contact" className="mt-2 inline-flex items-center gap-1 font-medium text-primary">Contacter ElooGo <ArrowRight className="h-4 w-4" /></Link></div>
          </div>
        </Reveal>
        <Reveal delay={80} className="rounded-3xl border bg-card p-5 shadow-soft sm:p-8">
          {done ? (
            <div className="flex min-h-80 flex-col items-center justify-center py-10 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600"><CheckCircle2 className="h-8 w-8" /></span>
              <h2 className="mt-5 text-2xl font-semibold">Demande bien reçue</h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Merci. Votre dossier a été transmis à l’équipe ElooGo. Nous reviendrons vers vous si une suite est nécessaire.</p>
              <Button asChild variant="outline" className="mt-6 rounded-full"><Link to="/">Retour à l’accueil</Link></Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5">
              <div><h2 className="text-xl font-semibold">{career ? "Candidature" : "Proposition de partenariat"}</h2><p className="mt-1 text-sm text-muted-foreground">Les champs marqués * sont obligatoires.</p></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="opp-name">Nom complet *</Label><Input id="opp-name" required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={(e) => update("name", e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="opp-email">Adresse e-mail *</Label><Input id="opp-email" type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={(e) => update("email", e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="opp-phone">Téléphone</Label><Input id="opp-phone" type="tel" maxLength={60} autoComplete="tel" value={form.phone} onChange={(e) => update("phone", e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="opp-org">{career ? "Organisation actuelle" : "Entreprise / organisation"}</Label><Input id="opp-org" maxLength={180} value={form.organization} onChange={(e) => update("organization", e.target.value)} /></div>
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="opp-role">{career ? "Poste ou spécialité recherchée" : "Type de partenariat"}</Label><Input id="opp-role" maxLength={180} placeholder={career ? "Ex. : agent service client, support technique…" : "Ex. : intégration, distribution, formation…"} value={form.role} onChange={(e) => update("role", e.target.value)} /></div>
                {career && <div className="space-y-2 sm:col-span-2"><Label htmlFor="opp-exp">Expérience et compétences</Label><Input id="opp-exp" maxLength={300} placeholder="Années d’expérience, langues, compétences…" value={form.experience} onChange={(e) => update("experience", e.target.value)} /></div>}
                {career && <div className="space-y-2 sm:col-span-2"><Label htmlFor="opp-cv">Lien sécurisé vers votre CV ou portfolio (HTTPS)</Label><Input id="opp-cv" type="url" placeholder="https://…" value={form.cvUrl} onChange={(e) => update("cvUrl", e.target.value)} /><p className="text-xs text-muted-foreground">Utilisez un lien que vous contrôlez et autorisez l’équipe à consulter. Évitez les liens contenant des mots de passe ou des données sensibles.</p></div>}
              </div>
              <div className="space-y-2"><Label htmlFor="opp-message">{career ? "Présentez votre motivation *" : "Votre proposition *"}</Label><Textarea id="opp-message" required minLength={20} maxLength={6000} rows={5} value={form.message} onChange={(e) => update("message", e.target.value)} placeholder={career ? "Parlez-nous de votre parcours, de votre motivation et de vos disponibilités…" : "Décrivez votre organisation, la valeur proposée et la collaboration envisagée…"} /></div>
              <div className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true"><Label htmlFor="opp-website">Ne pas remplir</Label><Input id="opp-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => update("website", e.target.value)} /></div>
              <label className="flex items-start gap-3 text-sm leading-5"><input type="checkbox" checked={form.consent} onChange={(e) => update("consent", e.target.checked)} className="mt-1 h-4 w-4 accent-primary" required /><span>J’accepte que l’équipe ElooGo utilise ces informations pour traiter ma demande et me recontacter. Consultez notre <Link to="/privacy" className="font-medium text-primary underline">politique de confidentialité</Link>.</span></label>
              <Button type="submit" disabled={busy} className="h-12 w-full rounded-xl">{busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Envoi en cours…</> : <>Envoyer ma demande <ArrowRight className="ml-2 h-4 w-4" /></>}</Button>
            </form>
          )}
        </Reveal>
      </section>
    </MarketingLayout>
  );
}
