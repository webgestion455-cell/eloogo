import { MfaGate } from "@/components/security/MfaGate";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Plus, ArrowRight, LogOut, Crown, Headset } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { roleLabel } from "@/modules/registry";

export const Route = createFileRoute("/_authenticated/app/")({
  head: () => ({ meta: [{ title: "Mes espaces — ElooGo" }, { name: "description", content: "Vos espaces d'entreprise." }, { property: "og:title", content: "Mes espaces — ElooGo" }, { property: "og:description", content: "Vos espaces d'entreprise." }] }),
  component: () => <MfaGate><Spaces /></MfaGate>,
});

function Spaces() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["my-tenants"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await db.from("tenant_members").select("role, tenants(id, slug, name, sector, plan_code)").eq("user_id", u.user?.id ?? "");
      if (error) throw error;
      return data as unknown as { role: string; tenants: { id: string; slug: string; name: string; sector: string; plan_code: string } }[];
    },
  });

  const admin = useQuery({ queryKey: ["is-admin"], queryFn: async () => Boolean((await db.rpc("claim_platform_admin")).data) });
  const support = useQuery({ queryKey: ["is-platform-support"], queryFn: async () => Boolean((await db.rpc("claim_platform_support")).data) });

  // Give platform administrators a direct route to their primary workspace.
  // The spaces directory remains available from the Super Admin navigation.
  useEffect(() => {
    if (admin.data === true && window.location.search !== "?view=spaces") navigate({ to: "/admin", replace: true });
  }, [admin.data, navigate]);

  const explicitSpacesView = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "spaces";
  useEffect(() => {
    if (admin.data === true && !explicitSpacesView) {
      void navigate({ to: "/admin", replace: true });
    }
  }, [admin.data, explicitSpacesView, navigate]);

  if (admin.isLoading) return <div className="grid min-h-[60vh] place-items-center text-muted-foreground"><span className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent"/></div>;
  if (admin.data === true && !explicitSpacesView) return <div className="grid min-h-[60vh] place-items-center text-muted-foreground" role="status" aria-label="Ouverture du Super Admin"><span className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent"/></div>;

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut({ scope: "global" });
    navigate({ to: "/auth", replace: true });
  }

  const canCreateWorkspace = Boolean(data?.some((m) => ["owner", "admin"].includes(m.role)));

  return (
    <div className="mx-auto min-h-[100dvh] w-full max-w-3xl px-3 py-5 sm:px-5 sm:py-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Logo />
        <div className="flex flex-wrap gap-1">{support.data && <Button asChild size="sm" variant="outline"><Link to="/support"><Headset className="mr-2 h-4 w-4" />Support ElooGo</Link></Button>}{admin.data && <><Button asChild size="sm" variant="outline"><Link to="/admin"><Crown className="mr-2 h-4 w-4" />Super Admin</Link></Button><Button asChild size="sm" variant="outline"><Link to="/admin-opportunites"><Headset className="mr-2 h-4 w-4" />Candidatures</Link></Button></> }<Button variant="ghost" size="sm" onClick={signOut}><LogOut className="mr-2 h-4 w-4" />Déconnexion (tous appareils)</Button></div>
      </div>
      <h1 className="mt-10 text-3xl font-semibold text-foreground">Mes espaces</h1>
      <div className="mt-6 space-y-3">
        {isLoading && <p className="text-muted-foreground">Chargement…</p>}
        {data?.map((m) => (
          <Link key={m.tenants.id} to="/app/$slug" params={{ slug: m.tenants.slug }} className="flex items-center justify-between rounded-xl border bg-card p-5 shadow-soft hover:border-primary">
            <div>
              <p className="font-semibold text-foreground">{m.tenants.name}</p>
              <p className="text-sm text-muted-foreground">{roleLabel(m.tenants.sector, m.role)} · plan {m.tenants.plan_code}</p>
            </div>
            <ArrowRight className="h-5 w-5 text-muted-foreground" />
          </Link>
        ))}
        {data && data.length === 0 && <p className="text-muted-foreground">Vous n'avez pas encore d'espace.</p>}
        {data && (data.length === 0 || canCreateWorkspace) && <Button asChild size="lg" className="mt-4 w-full sm:w-auto"><Link to="/onboarding"><Plus className="mr-2 h-4 w-4" />Créer un nouvel espace</Link></Button>}
      </div>
    </div>
  );
}
