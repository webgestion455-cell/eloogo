import { sendContactNotification } from "@/lib/email.functions";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Mail, Clock, ShieldCheck, Loader2 } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { db } from "@/lib/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { StatusAnim, MailFly } from "@/components/motion/Anim";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — ElooGo" },
      { name: "description", content: "Une question sur ElooGo, un partenariat ou une démonstration ? Contactez l'équipe." },
      { property: "og:title", content: "Contact — ElooGo" },
      { property: "og:description", content: "Parlons de votre projet." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const TOPICS = ["Démonstration", "Question commerciale", "Support technique", "Partenariat", "Presse", "Autre"];

function Page() {
  const [f, setF] = useState({ name: "", email: "", company: "", phone: "", topic: TOPICS[0]!, message: "", consent: false });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!done || !resultRef.current) return;
    const frame = window.requestAnimationFrame(() => {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      resultRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [done]);
  const set = (k: keyof typeof f, v: string | boolean) => setF({ ...f, [k]: v });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.consent) return toast.error("Merci d'accepter d'être recontacté.");
    setBusy(true);
    const { error } = await db.rpc("submit_contact", { p_name: f.name, p_email: f.email, p_company: f.company, p_phone: f.phone, p_topic: f.topic, p_message: f.message });
    setBusy(false);
    if (error) {
      const m = error.message;
      return toast.error(m.includes("invalid_email") ? "Adresse email invalide." : m.includes("invalid_message") ? "Votre message doit contenir au moins 10 caractères." : m.includes("rate_limited") ? "Trop de messages envoyés, réessayez dans quelques minutes." : m.includes("invalid_name") ? "Indiquez votre nom." : "Envoi impossible. Réessayez.");
    }
    setDone(true);
  }
  return (
    <MarketingLayout>
      <PageHero eyebrow="Contact" title="Parlons de votre projet." text="Démonstration, partenariat, question sur un secteur : notre équipe est disponible 24 h/24 et 7 j/7." />
      <section className="mx-auto grid max-w-6xl gap-8 px-5 md:grid-cols-[1fr_1.6fr]">
        <Reveal className="space-y-4">
          <div className="rounded-3xl border p-7"><MailFly className="h-20 w-20 text-foreground" /><p className="mt-4 text-lg font-semibold">Écrivez-nous</p><a href="mailto:contact@eloogo.app" className="text-sm text-muted-foreground hover:text-foreground">contact@eloogo.app</a></div>
          <div className="flex gap-3 rounded-3xl border p-6 text-sm"><Clock className="h-5 w-5 shrink-0 text-pink" /><div><p className="font-medium">Assistance 24 h/24 · 7 j/7</p><p className="text-muted-foreground">Les demandes sont suivies en continu. De nombreuses réponses et interventions sont réalisées en moins de 30 minutes ; ce délai dépend toutefois de la nature et de la complexité du dossier.</p></div></div>
          <div className="flex gap-3 rounded-3xl border p-6 text-sm"><ShieldCheck className="h-5 w-5 shrink-0 text-pink" /><div><p className="font-medium">Données protégées</p><p className="text-muted-foreground">Vos informations servent uniquement à vous répondre.</p></div></div>
        </Reveal>
        <Reveal delay={100} className="rounded-3xl border bg-card p-6 shadow-soft md:p-8">
          {done ? (
            <div ref={resultRef} tabIndex={-1} role="status" aria-live="polite" data-submission-result className="scroll-mt-24 py-10 text-center outline-none"><StatusAnim status="success" className="mx-auto h-32 w-32" /><h2 className="mt-4 text-2xl font-semibold">Message envoyé</h2><p className="mt-2 text-muted-foreground">Merci {f.name.split(" ")[0]}, Votre demande a bien été enregistrée. Notre équipe d’assistance la prend en charge.</p>
              <Button variant="outline" className="mt-6 rounded-full" onClick={() => { setDone(false); setF({ ...f, message: "" }); }}>Envoyer un autre message</Button></div>
          ) : (
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="c-name">Nom complet *</Label><Input id="c-name" required maxLength={100} autoComplete="name" placeholder="Ex. Awa Koné" value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="c-email">Email professionnel *</Label><Input id="c-email" type="email" required maxLength={200} autoComplete="email" placeholder="vous@entreprise.com" value={f.email} onChange={(e) => set("email", e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="c-co">Entreprise</Label><Input id="c-co" maxLength={120} autoComplete="organization" placeholder="Nom de votre entreprise" value={f.company} onChange={(e) => set("company", e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="c-ph">Téléphone</Label><Input id="c-ph" type="tel" maxLength={30} autoComplete="tel" placeholder="+229 01 23 45 67" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Sujet *</Label>
                <div className="flex flex-wrap gap-2">{TOPICS.map((t) => <button type="button" key={t} onClick={() => set("topic", t)} className={`rounded-full border px-3 py-1.5 text-sm transition ${f.topic === t ? "border-foreground bg-foreground text-background" : "hover:border-foreground/40"}`}>{t}</button>)}</div>
              </div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="c-msg">Votre message *</Label><Textarea id="c-msg" required minLength={10} maxLength={3000} rows={6} placeholder="Décrivez votre activité, votre besoin et vos délais." value={f.message} onChange={(e) => set("message", e.target.value)} /><p className="text-right text-xs text-muted-foreground">{f.message.length}/3000</p></div>
              <label className="flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border-2 border-border bg-muted/30 p-4 text-sm leading-6 text-foreground transition-colors hover:border-primary/60 has-[:checked]:border-primary has-[:checked]:bg-primary/5 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 sm:col-span-2"><input type="checkbox" className="mt-0.5 h-5 w-5 min-h-5 min-w-5 shrink-0 cursor-pointer appearance-auto accent-primary" checked={f.consent} onChange={(e) => set("consent", e.target.checked)} /><span className="min-w-0 flex-1">J'accepte que ElooGo utilise ces informations pour me recontacter.</span></label>
              <Button type="submit" disabled={busy} className="rounded-full sm:col-span-2">{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Envoyer le message</Button>
            </form>
          )}
        </Reveal>
      </section>
    </MarketingLayout>
  );
}
