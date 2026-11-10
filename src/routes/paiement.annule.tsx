import { createFileRoute } from "@tanstack/react-router";
import { XCircle } from "lucide-react";
import { z } from "zod";
export const Route = createFileRoute("/paiement/annule")({ validateSearch: z.object({ retry_to: z.string().optional() }), component: Cancelled });
function Cancelled() {
 const { retry_to } = Route.useSearch();
 const retry = retry_to && retry_to.startsWith("/app/") && !retry_to.startsWith("//") ? retry_to : "/app";
 return <main className="grid min-h-[75vh] place-items-center px-4 py-12"><section className="w-full max-w-lg rounded-3xl border bg-card p-7 text-center shadow-sm sm:p-10"><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-muted text-muted-foreground"><XCircle className="h-8 w-8" /></span><h1 className="mt-5 text-2xl font-bold">Paiement annulé</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">Vous avez quitté ou annulé le paiement. Aucune transaction ne sera considérée comme réglée. Vous pouvez reprendre quand vous le souhaitez.</p><a href={retry} className="mt-7 inline-flex rounded-full border px-5 py-2.5 text-sm font-semibold hover:bg-muted">Reprendre mon achat</a></section></main>;
}