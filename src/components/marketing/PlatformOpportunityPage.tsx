import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BriefcaseBusiness, Building2, CheckCircle2, Handshake, Loader2, Mail, ShieldCheck, Sparkles, UploadCloud, FileText } from "lucide-react";
import { toast } from "sonner";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";

type OpportunityKind = "career" | "partnership";
type FormState = { name: string; email: string; phone: string; organization: string; role: string; experience: string; cvUrl: string; message: string; website: string; consent: boolean };
const emptyForm: FormState = { name: "", email: "", phone: "", organization: "", role: "", experience: "", cvUrl: "", message: "", website: "", consent: false };

export function PlatformOpportunityPage({ kind }: { kind: OpportunityKind }) {
  const career = kind === "career";
  const [form, setForm] = useState<FormState>({ ...emptyForm });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [pendingCvId, setPendingCvId] = useState<string | null>(null);
  const [cvUploadFailed, setCvUploadFailed] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!done || !resultRef.current) return;
    const frame = window.requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      resultRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [done]);
  const update = (key: keyof FormState, value: string | boolean) => setForm((current) => ({ ...current, [key]: value }));
  async function uploadCv(submissionId: string, file: File) {
    const path = `${submissionId}/cv.pdf`;
    const { error: uploadError } = await supabase.storage.from("platform-applications").upload(path, file, { contentType: "application/pdf", upsert: false });
    if (uploadError && !uploadError.message.toLowerCase().includes("already exists")) throw uploadError;
    const { error: attachError } = await db.rpc("attach_platform_cv", { p_opportunity_id: submissionId });
    if (attachError) throw attachError;
  }

  async function retryCvUpload() {
    if (!pendingCvId || !cvFile || busy) return;
    setBusy(true);
    try {
      await uploadCv(pendingCvId, cvFile);
      setCvUploadFailed(false);
      setCvFile(null);
      toast.success("Votre CV a été joint de façon sécurisée.");
    } catch {
      toast.error("Le CV n’a pas encore pu être joint. Vérifiez votre connexion puis réessayez.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.consent) { toast.error("Veuillez accepter que l’équipe ElooGo vous recontacte."); return; }
    if (form.message.trim().length < 20) { toast.error("Ajoutez quelques détails à votre message (20 caractères minimum)."); return; }
    if (career && cvFile && form.cvUrl.trim()) { toast.error("Choisissez soit un fichier PDF, soit un lien CV, pas les deux."); return; }
    if (cvFile && (cvFile.type !== "application/pdf" || cvFile.size < 1 || cvFile.size > 10 * 1024 * 1024)) { toast.error("Le CV doit être un PDF de 10 Mo maximum."); return; }
    setBusy(true);
    const { data, error } = await db.rpc("submit_platform_opportunity", {
      p_kind: kind, p_name: form.name, p_email: form.email, p_phone: form.phone || null,
      p_organization: form.organization || null, p_role: form.role || null,
      p_experience: form.experience || null, p_cv_url: form.cvUrl || null,
      p_message: form.message, p_website: form.website,
    });
    if (error) {
      setBusy(false);
      const message = error.message.includes("rate_limited") ? "Vous avez déjà envoyé plusieurs demandes récemment. Réessayez plus tard."
        : error.message.includes("invalid_email") ? "Vérifiez votre adresse e-mail."
        : error.message.includes("invalid_cv_url") ? "Le lien du CV doit être une adresse HTTPS valide."
        : error.message.includes("invalid_message") ? "Le message doit contenir entre 20 et 6 000 caractères."
        : "L’envoi n’a pas abouti. Vérifiez les champs et réessayez.";
      toast.error(message);
      return;
    }
    const submissionId = typeof data === "string" ? data : null;
    if (career && cvFile && submissionId) {
      setPendingCvId(submissionId);
      try {
        await uploadCv(submissionId, cvFile);
        setCvFile(null);
        setCvUploadFailed(false);
      } catch {
        setCvUploadFailed(true);
        toast.error("Votre candidature est enregistrée, mais le CV n’a pas pu être joint. Vous pouvez réessayer ci-dessous.");
      }
    }
    setBusy(false);
    setDone(true);
  }

  return (
    <MarketingLayout>
      <PageHero eyebrow={career ? "Carrières ElooGo" : "Écosystème ElooGo"} title={career ? "Faites grandir l’expérience client avec nous." : "Construisons quelque chose d’utile, ensemble."} text={career ? "Rejoignez une équipe qui conçoit des outils numériques accessibles aux entreprises. Présentez votre parcours, vos compétences et le rôle qui vous intéresse." : "Technologie, distribution, intégration, formation ou développement commercial : partagez votre proposition de partenariat avec notre équipe."} />
      <section className="relative mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8 lg:pb-24">
        <div className="relative isolate overflow-hidden rounded-[2rem] border border-border/70 bg-card/55 p-3 shadow-[0_24px_80px_-42px_rgba(20,30,50,0.22)] backdrop-blur-sm sm:p-5 lg:rounded-[2.25rem] lg:p-7">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 -z-10 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 -z-10 h-72 w-72 rounded-full bg-primary/5 blur-3xl" />
          <div className="grid min-w-0 gap-4 lg:grid-cols-[0.82fr_1.18fr] lg:gap-6">
        <Reveal className="min-w-0">
          <div className="h-full rounded-[1.5rem] border border-border/60 bg-background/75 p-5 shadow-sm sm:p-7 lg:p-8">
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
        <Reveal delay={80} className="min-w-0 rounded-[1.5rem] border border-border/60 bg-background/90 p-5 shadow-sm sm:p-7 lg:p-8">
          {done ? (
            <div ref={resultRef} tabIndex={-1} role="status" aria-live="polite" data-submission-result className="flex min-h-80 scroll-mt-24 flex-col items-center justify-center py-10 text-center outline-none">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600"><CheckCircle2 className="h-8 w-8" /></span>
              <h2 className="mt-5 text-2xl font-semibold">Demande bien reçue</h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{cvUploadFailed ? "Votre dossier est enregistré. Le CV n’a pas encore pu être joint ; utilisez le bouton ci-dessous pour réessayer." : "Merci. Votre dossier a été transmis à l’équipe ElooGo. Nous reviendrons vers vous si une suite est nécessaire."}</p>
              {cvUploadFailed && cvFile && <Button onClick={() => void retryCvUpload()} disabled={busy} className="mt-4 rounded-xl">{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}Réessayer l’envoi du CV</Button>}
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
                {career && <div className="space-y-2 sm:col-span-2"><Label htmlFor="opp-cv-file">Joindre votre CV (PDF, 10 Mo maximum)</Label><label htmlFor="opp-cv-file" className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-4 transition hover:border-primary hover:bg-muted/40"><span className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary"><FileText className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{cvFile ? cvFile.name : "Choisir un fichier PDF"}</span><span className="block text-xs text-muted-foreground">{cvFile ? (cvFile.size / 1024 / 1024).toFixed(2) + " Mo" : "Fichier privé, consultable uniquement par les administrateurs autorisés"}</span></span><UploadCloud className="h-5 w-5 shrink-0 text-muted-foreground" /></label><input id="opp-cv-file" type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => setCvFile(e.target.files?.[0] ?? null)} /><p className="text-xs text-muted-foreground">Ou indiquez un lien CV/portfolio HTTPS ci-dessous.</p><Label htmlFor="opp-cv">Lien CV / portfolio (facultatif)</Label><Input id="opp-cv" type="url" placeholder="https://…" value={form.cvUrl} onChange={(e) => update("cvUrl", e.target.value)} /></div>}
              </div>
              <div className="space-y-2"><Label htmlFor="opp-message">{career ? "Présentez votre motivation *" : "Votre proposition *"}</Label><Textarea id="opp-message" required minLength={20} maxLength={6000} rows={5} value={form.message} onChange={(e) => update("message", e.target.value)} placeholder={career ? "Parlez-nous de votre parcours, de votre motivation et de vos disponibilités…" : "Décrivez votre organisation, la valeur proposée et la collaboration envisagée…"} /></div>
              <div className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true"><Label htmlFor="opp-website">Ne pas remplir</Label><Input id="opp-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => update("website", e.target.value)} /></div>
              <label className="flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border-2 border-border bg-muted/30 p-4 text-sm leading-6 transition-colors hover:border-primary/60 has-[:checked]:border-primary has-[:checked]:bg-primary/5 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2"><input type="checkbox" checked={form.consent} onChange={(e) => update("consent", e.target.checked)} className="mt-0.5 h-5 w-5 min-h-5 min-w-5 shrink-0 cursor-pointer appearance-auto accent-primary" required /><span className="min-w-0 flex-1 text-foreground">J’accepte que l’équipe ElooGo utilise ces informations pour traiter ma demande et me recontacter. Consultez notre <Link to="/privacy" className="font-semibold text-primary underline underline-offset-2">politique de confidentialité</Link>.</span></label>
              <Button type="submit" disabled={busy} className="h-12 w-full rounded-xl">{busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Envoi en cours…</> : <>Envoyer ma demande <ArrowRight className="ml-2 h-4 w-4" /></>}</Button>
            </form>
          )}
        </Reveal>
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
}
