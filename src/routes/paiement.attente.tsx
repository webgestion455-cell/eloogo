import { createFileRoute } from "@tanstack/react-router";
import { Clock3, ShieldCheck } from "lucide-react";
import { z } from "zod";
export const Route = createFileRoute("/paiement/attente")({ validateSearch: z.object({ retry_to: z.string().optional() }), component: Pending });
function Pending() {
 const { retry_to } = Route.useSearch();
 const retry = retry_to && retry_to.startsWith("/app/") && !retry_to.startsWith("//") ? retry_to : "/app";
 return <main className="grid min-h-[75vh] place-items-center px-4 py-12"><section className="w-full max-w-lg rounded-3xl border bg-card p-7 text-center shadow-sm sm:p-10"><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-amber-500/10 text-amber-600"><Clock3 className="h-8 w-8" /></span><h1 className="mt-5 text-2xl font-bold">Paiement en cours de vérification</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">Votre prestataire nous transmet la confirmation. Ne relancez pas le paiement immédiatement. L’activation sera effectuée après vérification sécurisée.</p><p className="mt-5 flex items-center justify-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4" />La confirmation serveur fait foi.</p><a href={retry} className="mt-7 inline-flex rounded-full border px-5 py-2.5 text-sm font-semibold hover:bg-muted">Retour à mon espace</a></section></main>;
}