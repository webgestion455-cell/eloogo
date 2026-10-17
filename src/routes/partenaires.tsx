import { createFileRoute } from "@tanstack/react-router";
import { PlatformOpportunityPage } from "@/components/marketing/PlatformOpportunityPage";

export const Route = createFileRoute("/partenaires")({
  head: () => ({ meta: [
    { title: "Partenaires — ElooGo" },
    { name: "description", content: "Proposez un partenariat technologique, commercial, de distribution ou de formation à ElooGo." },
    { name: "robots", content: "index,follow" },
  ] }),
  component: () => <PlatformOpportunityPage kind="partnership" />,
});
