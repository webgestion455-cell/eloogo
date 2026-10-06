import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Menu, X, ExternalLink, LogOut, ArrowLeftRight, MoreHorizontal, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { MfaGate } from "@/components/security/MfaGate";
import { ThemeToggle } from "@/lib/theme";
import { navFor, roleLabel } from "@/modules/registry";
import { TenantProvider, makeCtx, type Tenant } from "@/modules/tenant-context";

export const Route = createFileRoute("/_authenticated/app/$slug")({
  component: () => <MfaGate><TenantLayout /></MfaGate>,
});

function TenantLayout() {
  const { slug } = Route.useParams();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ["tenant", slug],
    queryFn: async () => {
      const { data: tenant, error } = await db.from("tenants").select("*").eq("slug", slug).maybeSingle();
      if (error) throw error;
      if (!tenant) return null;
      const [{ data: perms }, { data: role }] = await Promise.all([
        db.rpc("my_permissions", { _tenant: tenant.id }),
        db.rpc("tenant_role", { _tenant: tenant.id }),
      ]);
      return makeCtx(tenant as Tenant, (role as string) ?? "viewer", (perms as string[]) ?? []);
    },
  });

  if (isLoading) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Chargement de votre espace…</div>;
  if (!data) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold text-foreground">Espace introuvable</h1>
      <p className="text-muted-foreground">Cet espace n'existe pas ou vous n'en faites pas partie.</p>
      <Button asChild><Link to="/app">Mes espaces</Link></Button>
    </div>
  );

  const items = navFor(data.tenant.sector, data.tenant.enabled_modules).filter((n) => data.can(n.perm));
  const bottom = items.slice(0, 4);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const nav = (
    <nav className="flex h-full flex-col gap-1 p-4">
      <div className="mb-4 flex items-center justify-between"><Logo inverted /><button className="md:hidden text-sidebar-foreground" onClick={() => setOpen(false)} aria-label="Fermer le menu"><X className="h-5 w-5" /></button></div>
      <div className="mb-4 rounded-lg bg-sidebar-accent p-3">
        <p className="truncate font-semibold text-sidebar-accent-foreground">{data.tenant.name}</p>
        <p className="text-xs text-sidebar-foreground/70">{roleLabel(data.tenant.sector, data.role)}</p>
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto">
        {items.map((n, i) => (<div key={n.key}>
          {items[i - 1]?.group !== n.group && <p className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40">{n.group}</p>}
          <Link to={`/app/$slug/${n.to}` as "/app/$slug"} params={{ slug }} onClick={() => setOpen(false)}
            activeOptions={{ exact: n.to === "" }}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-semibold" }}>
            <n.icon className="h-4 w-4" />{n.label}
          </Link></div>
        ))}
      </div>
      <div className="space-y-0.5 border-t border-sidebar-border pt-3">
        <a href={`/s/${slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ExternalLink className="h-4 w-4" />Voir le site</a>
        <Link to="/app" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ArrowLeftRight className="h-4 w-4" />Changer d'espace</Link>
        <Link to="/compte" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ShieldCheck className="h-4 w-4" />Mon compte et sécurité</Link>
        <ThemeToggle className="mb-2 border-sidebar-border bg-transparent" />
        <button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><LogOut className="h-4 w-4" />Déconnexion</button>
      </div>
    </nav>
  );

  return (
    <TenantProvider value={data}>
      <div className="min-h-screen md:flex">
        <aside className="hidden w-64 shrink-0 bg-sidebar md:sticky md:top-0 md:block md:h-screen">{nav}</aside>
        {open && (
          <div className="fixed inset-0 z-50 md:hidden">
            <button className="absolute inset-0 bg-foreground/40" onClick={() => setOpen(false)} aria-label="Fermer" />
            <aside className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-sidebar">{nav}</aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:hidden">
            <button onClick={() => setOpen(true)} aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
            <span className="truncate font-semibold">{data.tenant.name}</span>
          </header>
          <main className="mx-auto max-w-6xl p-4 pb-28 md:p-8"><Outlet /></main>
          <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Navigation principale">
            {bottom.map((n) => (
              <Link key={n.key} to={`/app/$slug/${n.to}` as "/app/$slug"} params={{ slug }} activeOptions={{ exact: n.to === "" }}
                className="flex flex-col items-center gap-1 py-2.5 text-[10px] text-muted-foreground" activeProps={{ className: "text-foreground font-semibold" }}>
                <n.icon className="h-5 w-5" /><span className="max-w-full truncate px-1">{n.label}</span>
              </Link>
            ))}
            <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-1 py-2.5 text-[10px] text-muted-foreground"><MoreHorizontal className="h-5 w-5" />Plus</button>
          </nav>
        </div>
      </div>
    </TenantProvider>
  );
}
