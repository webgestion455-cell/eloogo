import { createFileRoute } from "@tanstack/react-router";
import { CustomerChatInbox } from "@/components/messaging/CustomerChatInbox";

export const Route = createFileRoute("/_authenticated/app/$slug/chat-clients")({
  head: () => ({
    meta: [
      { title: "Chat clients — ElooGo" },
      { name: "description", content: "Répondez aux visiteurs du site public de votre entreprise." },
    ],
  }),
  component: CustomerChatInbox,
});
