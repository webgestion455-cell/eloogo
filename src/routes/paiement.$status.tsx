import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { StatusAnim } from "@/components/motion/Anim";
import { Button } from "@/components/ui/button";

const COPY = {
  succes: { s: "success", t: "Paiement confirmé", d: "Merci ! Votre abonnement est activé. La confirmation peut prendre quelques secondes à apparaître dans votre espace." },
  echec: { s: "error", t: "Paiement non abouti", d: "Le paiement a été annulé ou refusé. Aucun montant n'a été débité. Vous pouvez réessayer à tout moment." },
  attente: { s: "pending", t: "Paiement en cours de traitement", d: "Votre paiement est en attente de confirmation par votre banque ou votre opérateur. Nous mettons à jour votre espace dès réception." },
} as const;

export const Route = createFileRoute("/paiement/$status")({
  beforeLoad: ({ params }) => { if (!(params.status in COPY)) throw notFound(); },
  head: ({ params }) => {
    const c = COPY[params.status as keyof typeof COPY] ?? COPY.attente;
    return { meta: [{ title: `${c.t} — Vitrelo` }, { name: "description", content: c.d }, { property: "og:title", content: c.t }, { property: "og:description", content: c.d }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] };
  },
  component: Page,
});

function Page() {
  const { status } = Route.useParams();
  const c = COPY[status as keyof typeof COPY];
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-background p-6 text-center text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-40" />
      <div className="relative max-w-md animate-rise rounded-3xl border bg-card p-10 shadow-deep" style={{ transform: "perspective(900px) rotateX(4deg)" }}>
        <StatusAnim status={c.s} className="mx-auto h-36 w-36" />
        <h1 className="mt-6 text-3xl font-semibold">{c.t}</h1>
        <p className="mt-3 text-muted-foreground">{c.d}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Button asChild className="rounded-full"><Link to="/app">Retour à mon espace</Link></Button>
          {c.s === "error" && <Button asChild variant="outline" className="rounded-full"><Link to="/tarifs">Voir les plans</Link></Button>}
        </div>
      </div>
    </div>
  );
}
