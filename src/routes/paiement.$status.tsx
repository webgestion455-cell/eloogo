import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { StatusAnim } from "@/components/motion/Anim";
import { Button } from "@/components/ui/button";
import { safePaymentRetryPath } from "@/lib/payment-retry";

type S = "success" | "error" | "pending" | "cancel";
const COPY: Record<string, { s: S; eyebrow: string; t: string; d: string; steps: string[] }> = {
  succes: { s: "success", eyebrow: "Paiement validé", t: "Bienvenue dans votre nouveau plan", d: "Votre paiement est confirmé. Votre abonnement est activé et votre facture est disponible dans la page Abonnement.", steps: ["Paiement reçu", "Abonnement activé", "Facture générée"] },
  echec: { s: "error", eyebrow: "Paiement refusé", t: "Le paiement n'a pas abouti", d: "Le prestataire n’a pas validé cette tentative. Vérifiez le statut de votre compte de paiement avant de recommencer, puis réessayez avec le même moyen ou un autre.", steps: ["Demande envoyée", "Refusé par le prestataire", "Aucun débit"] },
  attente: { s: "pending", eyebrow: "Paiement en attente", t: "Confirmation en cours", d: "Votre paiement attend la validation de votre banque ou de votre opérateur Mobile Money. Votre espace se met à jour automatiquement dès réception, vous pouvez fermer cette page.", steps: ["Demande envoyée", "Validation en cours", "Activation automatique"] },
  annule: { s: "cancel", eyebrow: "Paiement annulé", t: "Vous avez annulé le paiement", d: "Aucun montant n'a été débité et votre plan actuel reste inchangé. Vous pouvez reprendre à tout moment.", steps: ["Paiement interrompu", "Aucun débit", "Plan inchangé"] },
};
const TONE: Record<S, string> = { success: "var(--color-success)", error: "var(--color-destructive)", pending: "var(--color-pink)", cancel: "var(--color-muted-foreground)" };

export const Route = createFileRoute("/paiement/$status")({
  beforeLoad: ({ params }) => { if (!(params.status in COPY)) throw notFound(); },
  head: ({ params }) => {
    const c = COPY[params.status] ?? COPY["attente"]!;
    return { meta: [{ title: `${c.eyebrow} — ElooGo` }, { name: "description", content: c.d }, { property: "og:title", content: `${c.eyebrow} — ElooGo` }, { property: "og:description", content: c.d }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] };
  },
  component: Page,
});

function Page() {
  const { status } = Route.useParams();
  const c = COPY[status]!;
  const [step, setStep] = useState(0);
  const [retryTo, setRetryTo] = useState<string | null>(null);
  useEffect(() => { const query = new URLSearchParams(window.location.search); setRetryTo(safePaymentRetryPath(query.get("retry_to"))); }, []);
  useEffect(() => { const iv = setInterval(() => setStep((s) => Math.min(s + 1, c.steps.length)), 650); return () => clearInterval(iv); }, [c.steps.length]);
  const tone = TONE[c.s];
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-background p-4 text-center text-foreground sm:p-6">
      <div className="bg-aurora pointer-events-none" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-25 blur-3xl pay-blob" style={{ background: tone }} />
      {c.s === "success" && <div className="pointer-events-none absolute inset-0" aria-hidden>{Array.from({ length: 18 }, (_, i) => <span key={i} className="pay-confetti" style={{ left: `${(i * 53) % 100}%`, animationDelay: `${(i % 6) * 0.18}s`, background: i % 3 ? "var(--color-pink)" : "var(--color-foreground)" }} />)}</div>}
      <div className="pay-card relative w-full max-w-lg rounded-3xl border bg-card/90 p-7 shadow-deep backdrop-blur sm:p-10">
        <div className="pay-orbit mx-auto grid h-40 w-40 place-items-center"><StatusAnim status={c.s} className="h-36 w-36" /></div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[.2em]" style={{ color: tone }}>{c.eyebrow}</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{c.t}</h1>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">{c.d}</p>
        <ol className="mt-7 space-y-2 text-left text-sm">
          {c.steps.map((s, i) => (
            <li key={s} className={`flex items-center gap-3 rounded-xl border px-3 py-2 transition-all duration-500 ${i < step ? "translate-x-0 opacity-100" : "translate-x-4 opacity-0"}`}>
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-background" style={{ background: tone }}>{i + 1}</span>{s}
              {c.s === "pending" && i === 1 && <span className="ml-auto h-2 w-2 animate-ping rounded-full" style={{ background: tone }} />}
            </li>
          ))}
        </ol>
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild className="rounded-full"><Link to="/app">{c.s === "success" ? "Ouvrir mon espace" : "Retour à mon espace"}</Link></Button>
          {(c.s === "error" || c.s === "cancel") && <Button asChild variant="outline" className="rounded-full"><a href={retryTo ?? "/tarifs"}>Reprendre le paiement</a></Button>}
          {c.s !== "success" && <Button asChild variant="ghost" className="rounded-full"><Link to="/contact">Contacter le support</Link></Button>}
        </div>
      </div>
    </div>
  );
}
