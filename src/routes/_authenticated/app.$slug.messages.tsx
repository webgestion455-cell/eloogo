import { createFileRoute } from "@tanstack/react-router";
import { TeamMessenger } from "@/components/messaging/TeamMessenger";

export const Route = createFileRoute("/_authenticated/app/$slug/messages")({
  head: () => ({
    meta: [
      { title: "Messagerie d'équipe — ElooGo" },
      { name: "description", content: "Messagerie privée et groupes de votre espace ElooGo." },
    ],
  }),
  component: TeamMessenger,
});
