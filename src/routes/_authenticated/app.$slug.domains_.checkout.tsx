import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { useTenant } from "@/modules/tenant-context";

export const Route = createFileRoute("/_authenticated/app/$slug/domains_/checkout")({
  validateSearch: z.object({ domain: z.string().max(253), years: z.coerce.number().int().min(1).max(5).optional() }),
  head: () => ({ meta: [{ title: "Paiement du domaine — ElooGo" }] }),
  component: CheckoutRedirect,
});

function CheckoutRedirect() {
  const { tenant } = useTenant();
  const { domain, years } = Route.useSearch();
  useEffect(() => {
    const query = new URLSearchParams({ purpose: "domain", domain, years: String(years ?? 1) });
    window.location.replace(`/app/${tenant.slug}/payment?${query.toString()}`);
  }, [tenant.slug, domain, years]);
  return <div className="mx-auto grid min-h-[50vh] max-w-xl place-items-center text-center"><div><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" /><p className="mt-4 font-medium">Ouverture de la page de paiement sécurisée…</p><p className="mt-1 text-sm text-muted-foreground">Vous allez retrouver le récapitulatif de votre domaine et les moyens disponibles dans votre pays.</p></div></div>;
}
