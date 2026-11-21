import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { Lock, Ban } from "lucide-react";
import { PAGE_FEATURE, FEATURE_LABELS, minPlanFor, useTenantFeatures } from "@/lib/plan-features";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Menu, X, ExternalLink, LogOut, ArrowLeftRight, MoreHorizontal, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Forbidden } from "@/components/PageHeader";
import { Logo } from "@/components/Logo";
import { MfaGate } from "@/components/security/MfaGate";
import { TenantAdminMfaGate } from "@/components/security/TenantAdminMfaGate";
import { ThemeToggle } from "@/lib/theme";
import { bottomNavFor, navFor, roleLabel } from "@/modules/registry";
import { TenantProvider, makeCtx, type Tenant } from "@/modules/tenant-context";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { ElooGoSupportChat } from "@/components/support/ElooGoSupportChat";
import { toast } from "sonner";
import { canAccessTenantRoute } from "@/lib/tenant-route-access";

export const Route = createFileRoute("/_authenticated/app/$slug")({
  component: TenantRoute,
});

function TenantRoute() {
  const { slug } = Route.useParams();
  return <MfaGate><TenantAdminMfaGate slug={slug}><TenantLayout /></TenantAdminMfaGate></MfaGate>;
}

function TenantLayout() {
  const { slug } = Route.useParams();
  const [open, setOpen] = useState(false);
  const [conversationOpen, setConversationOpen] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<{ messages: number; chats: number }>({ messages: 0, chats: 0 });
  const qc = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  useEffect(() => {
    const handleConversationState = (event: Event) => setConversationOpen(Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open));
    window.addEventListener("eloogo:conversation-state", handleConversationState);
    return () => window.removeEventListener("eloogo:conversation-state", handleConversationState);
  }, []);
  const isPaymentRoute = pathname.endsWith("/payment");
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["tenant", slug, user?.id],
    enabled: !authLoading && Boolean(user?.id),
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getSession();
      if (!auth.session || auth.session.user.id !== user?.id) throw new Error("Session non prête. Réessayez.");
      const { data: tenant, error } = await db.from("tenants").select("*").eq("slug", slug).maybeSingle();
      if (error) throw error;
      if (!tenant) return null;
      const [{ data: perms, error: permsError }, { data: role, error: roleError }] = await Promise.all([
        db.rpc("my_permissions", { _tenant: tenant.id }),
        db.rpc("tenant_role", { _tenant: tenant.id }),
      ]);
      // Never turn a failed permission/role RPC into an empty permission list:
      // that incorrectly presents a valid owner as a non-admin and caches the denial.
      if (permsError) throw permsError;
      if (roleError) throw roleError;
      if (!role) throw new Error("Impossible de vérifier le rôle de cet espace.");
      const resolvedPerms = (perms as string[] | null) ?? [];
      if (role === "owner" && !resolvedPerms.includes("*")) {
        throw new Error("La vérification MFA de cette session n'a pas donné les droits propriétaire attendus.");
      }
      return makeCtx(tenant as Tenant, role as string, resolvedPerms);
    },
    retry: 2,
    retryDelay: (attempt) => Math.min(400 * 2 ** attempt, 2000),
  });

  const featsQ = useTenantFeatures(data?.tenant.id);
  useEffect(() => {
    if (!data?.tenant.id) return;
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    const refreshUnread = async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) return;
        const [{ data: conversations, error: conversationsError }, { data: messages, error: messagesError }] = await Promise.all([
          db.from("tenant_conversations").select("id,type").eq("tenant_id", data.tenant.id).limit(1000),
          db.from("tenant_messages").select("id,conversation_id,sender_id,sender_type").eq("tenant_id", data.tenant.id).order("created_at", { ascending: false }).limit(1000),
        ]);
        if (conversationsError || messagesError || !active) return;
        const conversationTypes = new Map((conversations ?? []).map((row: { id: string; type: string }) => [row.id, row.type]));
        const incoming = (messages ?? []).filter((row: { id: string; conversation_id: string; sender_id: string | null; sender_type: string }) => row.sender_id !== auth.user!.id);
        if (!incoming.length) { setUnreadCounts({ messages: 0, chats: 0 }); return; }
        const { data: reads, error: readsError } = await db.from("tenant_message_reads").select("message_id")
          .eq("tenant_id", data.tenant.id).eq("user_id", auth.user.id).in("message_id", incoming.map((row: { id: string }) => row.id));
        if (readsError || !active) return;
        const readIds = new Set((reads ?? []).map((row: { message_id: string }) => row.message_id));
        let messagesUnread = 0;
        let chatsUnread = 0;
        for (const row of incoming) {
          if (readIds.has(row.id)) continue;
          if (conversationTypes.get(row.conversation_id) === "customer_chat") chatsUnread++;
          else messagesUnread++;
        }
        setUnreadCounts({ messages: messagesUnread, chats: chatsUnread });
      } catch { /* Keep the last known counts if the connection is temporarily unavailable. */ }
    };
    void refreshUnread();
    const timer = window.setInterval(() => void refreshUnread(), 15000);
    channel = supabase.channel("tenant-unread-badges-" + data.tenant.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "tenant_messages", filter: "tenant_id=eq." + data.tenant.id }, () => void refreshUnread())
      .on("postgres_changes", { event: "*", schema: "public", table: "tenant_message_reads", filter: "tenant_id=eq." + data.tenant.id }, () => void refreshUnread())
      .subscribe();
    return () => { active = false; window.clearInterval(timer); if (channel) void supabase.removeChannel(channel); };
  }, [data?.tenant.id]);
  useEffect(() => {
    if (!data || pathname !== `/app/${slug}` || data.can("dashboard.view")) return;
    const firstAllowed = navFor(data.tenant.sector, data.tenant.enabled_modules).find((item) => data.can(item.perm));
    if (firstAllowed) {
      navigate({ to: `/app/$slug/${firstAllowed.to}` as never, params: { slug }, replace: true });
    }
  }, [data, pathname, slug, navigate]);
  if (authLoading || isLoading) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Chargement de votre espace…</div>;
  if (isError && !data) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold text-foreground">Connexion momentanément indisponible</h1>
      <p className="max-w-md text-muted-foreground">ElooGo n’a pas pu vérifier votre espace. Vos données ne sont pas perdues ; réessayez dans un instant.</p>
      <Button onClick={() => void refetch()}>Réessayer</Button>
      <Button variant="ghost" asChild><Link to="/app">Mes espaces</Link></Button>
    </div>
  );
  if (!data) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold text-foreground">Espace introuvable</h1>
      <p className="text-muted-foreground">Cet espace n'existe pas ou vous n'en faites pas partie.</p>
      <Button asChild><Link to="/app">Mes espaces</Link></Button>
    </div>
  );

  const feats = featsQ.data;
  const locked = (key: string) => { const f = PAGE_FEATURE[key]; return Boolean(f && featsQ.isSuccess && feats && feats[f] !== true); };
  const seg = pathname.split("/")[3] ?? "";
  const routeFeature = PAGE_FEATURE[seg];
  const featureCheckPending = Boolean(routeFeature && featsQ.isPending && !featsQ.data);
  const featureCheckFailed = Boolean(routeFeature && featsQ.isError && !featsQ.data);
  const lockedFeature = routeFeature && locked(seg) ? routeFeature : null;
  const tenantStatus = (data.tenant as Tenant & { status?: string }).status;
  const suspended = tenantStatus === "suspended";
  const deletionPending = tenantStatus === "deletion_pending";
  const allItems = navFor(data.tenant.sector, data.tenant.enabled_modules);
  const items = allItems.filter((n) => data.can(n.perm) || (n.key === "school-management" && data.can("rec.grade")));
  const bottom = bottomNavFor(items, data.tenant.sector, 4);
  // Resolve every tenant route against the same sector/module/permission registry used by navigation.
  // Unknown or disabled routes are denied by default (never implicitly public to a tenant member).
  const routeKind = pathname.split("/")[4];
  const routeItem = allItems.find((item) => item.to === seg || (seg === "m" && routeKind && item.to === `m/${routeKind}`));
  const requiredPermission = routeItem?.perm;
  // Notifications are available to every tenant member; RLS limits the list to their own records.
  // Checkout shells are also special routes whose operations enforce their own permissions server-side.
  const routeDenied = !canAccessTenantRoute(seg, routeKind, requiredPermission, data.can);

  async function cancelWorkspaceDeletion() {
    const { error } = await db.rpc("cancel_tenant_deletion", { p_tenant: data.tenant.id });
    if (error) return toast.error("Impossible d’annuler la suppression. Contactez le support ElooGo.");
    toast.success("Suppression annulée. Votre espace est de nouveau actif.");
    await qc.invalidateQueries({ queryKey: ["tenant", slug] });
  }

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      toast.error("La déconnexion n’a pas abouti. Réessayez.");
      return;
    }
    window.location.replace("/auth");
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
            activeProps={{ className: "bg-sidebar-accent text-sidebar-primary font-semibold ring-1 ring-inset ring-sidebar-primary/15" }}>
            <n.icon className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{n.label}</span>{((n.key === "messages" ? unreadCounts.messages : n.key === "chat-clients" ? unreadCounts.chats : 0) > 0) && <span className="grid min-h-5 min-w-5 shrink-0 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{Math.min(99, n.key === "messages" ? unreadCounts.messages : unreadCounts.chats)}</span>}{locked(n.key) && <Lock className="h-3 w-3 shrink-0 opacity-60" aria-label="Plan supérieur requis" />}
          </Link></div>
        ))}
      </div>
      <div className="space-y-0.5 border-t border-sidebar-border pt-3">
        {data.tenant.sector !== "live_chat" && <a href={`/s/${slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ExternalLink className="h-4 w-4" />Voir le site</a>}
        <Link to="/app" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ArrowLeftRight className="h-4 w-4" />Changer d'espace</Link>
        <Link to="/compte" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ShieldCheck className="h-4 w-4" />Mon compte et sécurité</Link>
        <ThemeToggle className="mb-2 border-sidebar-border bg-transparent" />
        <button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><LogOut className="h-4 w-4" />Déconnexion</button>
      </div>
    </nav>
  );

  return (
    <TenantProvider value={data}>
      <div className="min-h-screen min-w-0 md:flex">
        {!isPaymentRoute && !conversationOpen && <aside className="hidden w-64 shrink-0 bg-sidebar md:sticky md:top-0 md:block md:h-screen">{nav}</aside>}
        {!isPaymentRoute && open && !conversationOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <button className="absolute inset-0 bg-foreground/40" onClick={() => setOpen(false)} aria-label="Fermer" />
            <aside className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-sidebar">{nav}</aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          {!isPaymentRoute && !conversationOpen && <div className="fixed right-6 top-5 z-40 hidden md:block"><NotificationCenter tenantId={data.tenant.id} slug={data.tenant.slug} locale={data.tenant.locale} variant="desktop" /></div>}
          {!isPaymentRoute && !conversationOpen && <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:hidden">
            <button onClick={() => setOpen(true)} aria-label="Ouvrir le menu" className="flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-0.5"><Menu className="h-4 w-4" /><span className="text-[9px] font-semibold tracking-[0.12em]">MENU</span></button>
            <span className="truncate font-semibold">{data.tenant.name}</span>
            <div className="ml-auto"><NotificationCenter tenantId={data.tenant.id} slug={data.tenant.slug} locale={data.tenant.locale} variant="mobile" /></div>
          </header>}
          <main className={isPaymentRoute ? "min-h-[100svh] w-full min-w-0 overflow-x-clip p-0" : "app-main mx-auto w-full min-w-0 max-w-6xl overflow-x-clip p-3 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:p-4 md:p-8"}>
            {deletionPending ? (
              <div className="mx-auto max-w-2xl border-y border-destructive/25 py-10 text-center sm:py-14">
                <Ban className="mx-auto h-11 w-11 text-destructive" />
                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-destructive">Suppression programmée</p>
                <h1 className="mt-2 text-2xl font-semibold">Cet espace est temporairement hors ligne</h1>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">Une demande de suppression a été enregistrée. Le site public est désactivé et l’espace peut être récupéré pendant 30 jours en annulant la demande.</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  <Button onClick={() => void cancelWorkspaceDeletion()} className="rounded-xl">Annuler la suppression</Button>
                  <Button asChild variant="outline" className="rounded-xl"><a href="/contact">Contacter ElooGo</a></Button>
                </div>
              </div>
            ) : suspended ? (
              <div className="mx-auto max-w-2xl border-y border-border/70 py-10 text-center sm:py-14"><Ban className="mx-auto h-10 w-10 text-destructive" /><h1 className="mt-4 text-2xl font-semibold">Espace suspendu</h1><p className="mt-2 text-muted-foreground">Cet espace a été suspendu par l'équipe ElooGo{(data.tenant as Tenant & { suspended_reason?: string }).suspended_reason ? ` : ${(data.tenant as Tenant & { suspended_reason?: string }).suspended_reason}` : "."} Votre site public est hors ligne. Contactez-nous pour le réactiver.</p><Button asChild className="mt-6 rounded-full"><a href="/contact">Contacter ElooGo</a></Button></div>
            ) : featureCheckPending ? (
              <div className="mx-auto max-w-lg rounded-3xl border bg-card p-8 text-center shadow-soft"><p className="font-semibold">Vérification de votre abonnement…</p><p className="mt-2 text-sm text-muted-foreground">Nous vérifions les fonctionnalités incluses dans votre plan.</p></div>
            ) : featureCheckFailed ? (
              <div className="mx-auto max-w-lg rounded-3xl border bg-card p-8 text-center shadow-soft"><h1 className="text-xl font-semibold">Vérification momentanément indisponible</h1><p className="mt-2 text-sm text-muted-foreground">Nous n’avons pas pu confirmer les droits de votre abonnement. Cela ne signifie pas que votre plan est insuffisant.</p><Button className="mt-5" onClick={() => void featsQ.refetch()}>Réessayer</Button></div>
            ) : lockedFeature ? (
              <div className="mx-auto max-w-lg rounded-3xl border bg-card p-8 text-center shadow-soft"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-pink/10 text-pink"><Lock className="h-6 w-6" /></span><h1 className="mt-4 text-2xl font-semibold">{FEATURE_LABELS[lockedFeature]}</h1><p className="mt-2 text-muted-foreground">Cette fonctionnalité est incluse dans le plan {minPlanFor(lockedFeature)}. Passez au plan supérieur pour la débloquer immédiatement.</p><Button asChild className="mt-6 rounded-full"><Link to="/app/$slug/billing" params={{ slug }}>Voir les plans</Link></Button></div>
            ) : routeDenied ? <Forbidden /> : <Outlet />}
          </main>

        </div>
        {!isPaymentRoute && !open && !conversationOpen && <nav style={{ gridTemplateColumns: `repeat(${bottom.length + 1}, minmax(0, 1fr))` }} className="fixed inset-x-0 bottom-0 z-20 grid min-h-16 border-t border-border/80 bg-background/95 pt-1 pb-[max(.35rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.06)] backdrop-blur-xl md:hidden" aria-label="Navigation principale">
          {bottom.map((n) => (
            <Link key={n.key} to={`/app/$slug/${n.to}` as "/app/$slug"} params={{ slug }} activeOptions={{ exact: n.to === "" }}
              className="min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] text-muted-foreground transition-colors sm:text-[11px]" activeProps={{ className: "text-primary font-semibold" }}>
              <span className="relative"><n.icon className="h-5 w-5" />{((n.key === "messages" ? unreadCounts.messages : n.key === "chat-clients" ? unreadCounts.chats : 0) > 0) && <span className="absolute -right-2 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground">{Math.min(99, n.key === "messages" ? unreadCounts.messages : unreadCounts.chats)}</span>}</span><span className="max-w-full truncate px-1">{n.label}</span>
            </Link>
          ))}
          <button onClick={() => setOpen(true)} className="min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] text-muted-foreground transition-colors sm:text-[11px]"><MoreHorizontal className="h-5 w-5" />Plus</button>
        </nav>}
      </div>
      {data.role === "owner" && pathname === `/app/${slug}` && <ElooGoSupportChat />}
    </TenantProvider>
  );
}
