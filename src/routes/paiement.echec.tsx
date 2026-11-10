import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { z } from "zod";
export const Route = createFileRoute("/paiement/echec")({ validateSearch: z.object({ retry_to: z.string().optional() }), component: Failed });
function Failed() {
 const { retry_to } = Route.useSearch();
 const retry = retry_to && retry_to.startsWith("/app/") && !retry_to.startsWith("//") ? retry_to : "/app";
 return <main className="grid min-h-[75vh] place-items-center px-4 py-12"><section className="w-full max-w-lg rounded-3xl border bg-card p-7 text-center shadow-sm sm:p-10"><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-destructive/10 text-destructive"><AlertTriangle className="h-8 w-8" /></span><h1 className="mt-5 text-2xl font-bold">Paiement non abouti</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">Le prestataire n’a pas confirmé le paiement. Aucun accès ni achat ne sera activé sans confirmation. Vous pouvez réessayer ou choisir un autre moyen de paiement.</p><a href={retry} className="mt-7 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"><RefreshCw className="h-4 w-4" />Réessayer</a></section></main>;
}