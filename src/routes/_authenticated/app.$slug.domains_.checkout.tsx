import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { useTenant } from "@/modules/tenant-context";

export const Route = createFileRoute("/_authenticated/app/$slug/domains_/checkout")({
  validateSearch: z.object({ domain: z.string().max(253) }),
  head: () => ({ meta: [{ title: "Paiement du domaine — ElooGo" }, { name: "description", content: "Finalisez l'achat de votre nom de domaine." }] }),
  component: DomainCheckoutRedirect,
});

function DomainCheckoutRedirect() {
  const { tenant } = useTenant();
  const { domain } = Route.useSearch();
  useEffect(() => {
    const params = new URLSearchParams({ type: "domain", domain });
    window.location.replace(`/app/${tenant.slug}/payment-checkout?${params.toString()}`);
  }, [tenant.slug, domain]);
  return <div className="grid min-h-64 place-items-center gap-3 text-sm text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" />Ouverture du paiement sécurisé ElooGo…</div>;
}
