import { createFileRoute } from "@tanstack/react-router";
import { PlatformOpportunityPage } from "@/components/marketing/PlatformOpportunityPage";

export const Route = createFileRoute("/carrieres")({
  head: () => ({ meta: [
    { title: "Carrières — Rejoindre ElooGo" },
    { name: "description", content: "Postulez auprès d’ElooGo pour les métiers du service client, du support technique et des opérations." },
    { name: "robots", content: "index,follow" },
  ] }),
  component: () => <PlatformOpportunityPage kind="career" />,
});
