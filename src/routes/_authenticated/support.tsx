import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { MfaGate } from "@/components/security/MfaGate";
import { ElooGoSupportInbox } from "@/components/admin/ElooGoSupportInbox";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { db } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Loader2, ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/_authenticated/support")({
  validateSearch: z.object({ conversation: z.string().uuid().optional() }),
  head: () => ({ meta: [{ title: "Support ElooGo — ElooGo" }, { name: "description", content: "Traitement des demandes de support des entreprises clientes." }] }),
  component: () => <MfaGate><SupportWorkspace /></MfaGate>,
});

function SupportWorkspace() {
  const { conversation } = Route.useSearch();
  const access = useQuery({
    queryKey: ["platform-support-access"],
    queryFn: async () => {
      const { data, error } = await db.rpc("claim_platform_support");
      if (error) throw error;
      return Boolean(data);
    },
  });

  if (access.isLoading) return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (access.isError || !access.data) return (
    <div className="mx-auto grid min-h-[70vh] max-w-lg place-items-center p-6 text-center">
      <div><ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-xl font-semibold">Accès réservé au support ElooGo</h1><p className="mt-2 text-sm text-muted-foreground">Votre compte ne dispose pas du rôle de support de la plateforme.</p><Button asChild className="mt-5"><Link to="/app">Retour à mes espaces</Link></Button></div>
    </div>
  );

  return <main className="mx-auto min-h-screen max-w-7xl space-y-5 p-3 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><Logo /><Button asChild variant="outline" size="sm"><Link to="/app">Mes espaces</Link></Button></header>
    <div><h1 className="text-2xl font-semibold">Espace support ElooGo</h1><p className="text-sm text-muted-foreground">Gérez les demandes des entreprises, attribuez les conversations, répondez et clôturez les demandes depuis cet espace.</p></div>
    <SupportAgentProfile />
    <ElooGoSupportInbox initialConversationId={conversation} />
  </main>;
}
