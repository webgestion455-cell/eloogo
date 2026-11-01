import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { MfaGate } from "@/components/security/MfaGate";
import { ElooGoSupportInbox } from "@/components/admin/ElooGoSupportInbox";
import { PlatformCustomerEmailInbox } from "@/components/admin/PlatformCustomerEmailInbox";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { db } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";

import { Loader2, ShieldAlert, LogOut, LayoutDashboard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/support")({
  validateSearch: z.object({ conversation: z.string().uuid().optional() }),
  head: () => ({ meta: [{ title: "Support ElooGo — ElooGo" }, { name: "description", content: "Traitement des demandes de support des entreprises clientes." }] }),
  component: () => <MfaGate><SupportWorkspace /></MfaGate>,
});

function SupportWorkspace() {
  const { conversation } = Route.useSearch();
  const navigate = useNavigate();
  const access = useQuery({
    queryKey: ["platform-support-access"],
    queryFn: async () => {
      const { data: directSupport, error: supportError } = await db.rpc("claim_platform_support");
      if (supportError) throw supportError;
      if (directSupport) return true;
      // Invited staff are authorized by their server-validated department permission,
      // not necessarily by the legacy platform-support role.
      const { data: staffSupport, error: staffError } = await db.rpc("claim_platform_staff_permission", { p_permission: "support.manage" });
      if (staffError) throw staffError;
      return Boolean(staffSupport);
    },
  });

  if (access.isLoading) return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (access.isError || !access.data) return (
    <div className="mx-auto grid min-h-[70vh] max-w-lg place-items-center p-6 text-center">
      <div><ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-xl font-semibold">Accès réservé au support ElooGo</h1><p className="mt-2 text-sm text-muted-foreground">Votre compte ne dispose pas du rôle de support de la plateforme.</p><Button asChild className="mt-5"><Link to="/app">Retour à mes espaces</Link></Button></div>
    </div>
  );

  async function signOut() {
    await supabase.auth.signOut({ scope: "global" });
    await navigate({ to: "/auth", replace: true });
  }

  return <main className="mx-auto min-h-screen max-w-7xl space-y-5 p-3 pb-24 sm:p-6 sm:pb-6">
    <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b bg-background/95 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <Logo />
      <nav aria-label="Navigation de l’équipe ElooGo" className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm"><Link to="/staff"><LayoutDashboard className="mr-1.5 h-4 w-4"/>Mon espace équipe</Link></Button>
        <Button asChild variant="outline" size="sm"><Link to="/app">Mes espaces</Link></Button>
        <Button variant="outline" size="sm" onClick={() => void signOut()}><LogOut className="mr-1.5 h-4 w-4"/>Déconnexion</Button>
      </nav>
    </header>
    <div><h1 className="text-2xl font-semibold">Espace support ElooGo</h1><p className="text-sm text-muted-foreground">Gérez les demandes des entreprises, attribuez les conversations, répondez et clôturez les demandes depuis cet espace.</p></div>
    <SupportAgentProfile />
    <ElooGoSupportInbox initialConversationId={conversation} />
    <PlatformCustomerEmailInbox />
    <nav aria-label="Navigation mobile" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t bg-background/95 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden">
      <Link to="/support" className="flex flex-col items-center gap-1 rounded-lg py-2 text-xs font-medium text-primary"><span aria-hidden="true">◉</span>Support</Link>
      <Link to="/staff" className="flex flex-col items-center gap-1 rounded-lg py-2 text-xs text-muted-foreground"><LayoutDashboard className="h-4 w-4"/>Mon équipe</Link>
      <button type="button" onClick={() => void signOut()} className="flex flex-col items-center gap-1 rounded-lg py-2 text-xs text-muted-foreground"><LogOut className="h-4 w-4"/>Déconnexion</button>
    </nav>
  </main>;
}
