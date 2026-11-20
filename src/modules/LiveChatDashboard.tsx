import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Inbox, MessageCircle, Mail, Wallet, Users, ArrowUpRight, MessagesSquare, Headphones, Sparkles, CreditCard } from "lucide-react";
import { getLiveDashboardStats } from "@/lib/live-messages.functions";
import { useTenant } from "@/modules/tenant-context";

export function LiveChatDashboard() {
  const { tenant, can } = useTenant();
  const loadStats = useServerFn(getLiveDashboardStats);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["live-chat-dashboard", tenant.id],
    refetchInterval: 15000,
    queryFn: async () => {
      return loadStats({ data: { tenantId: tenant.id } });
    },
  });
  const links = [
    { title: "Chat clients", desc: "Répondez aux visiteurs et poursuivez leurs échanges.", to: "chat-clients", icon: MessageCircle, visible: can("messages.manage"), tone: "bg-primary/10 text-primary" },
    { title: "E-mails clients", desc: "Gérez les échanges e-mail et envoyez vos réponses.", to: "customer-email", icon: Mail, visible: can("messages.manage"), tone: "bg-sky-500/10 text-sky-600" },
    { title: "Messages & crédits", desc: "Suivez votre consommation et votre solde de messages.", to: "live-messages", icon: Wallet, visible: can("billing.manage"), tone: "bg-amber-500/10 text-amber-600" },
    { title: "Messagerie d'équipe", desc: "Collaborez dans vos conversations internes.", to: "messages", icon: MessagesSquare, visible: can("messages.view"), tone: "bg-violet-500/10 text-violet-600" },
    { title: "Équipe & accès", desc: "Gérez les collaborateurs et leurs autorisations.", to: "team", icon: Users, visible: can("team.manage"), tone: "bg-emerald-500/10 text-emerald-600" },
  ].filter((item) => item.visible);
  return <div className="animate-rise space-y-6 sm:space-y-8">
    <section className="relative overflow-hidden rounded-3xl border bg-card p-5 shadow-sm sm:p-8">
      <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-primary/10 blur-3xl" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-semibold text-primary"><Sparkles className="h-3.5 w-3.5" /> ELOOGO LIVE · ESPACE DE COMMUNICATION</span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Bonjour, {tenant.name}</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">Retrouvez vos conversations clients, vos e-mails et les échanges de votre équipe dans un seul espace.</p>
        </div>
        {can("messages.manage") && <Link to="/app/$slug/chat-clients" params={{ slug: tenant.slug }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90">Ouvrir les conversations <ArrowUpRight className="h-4 w-4" /></Link>}
      </div>
    </section>
    {isError && <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><span className="text-destructive">Les statistiques ne sont pas disponibles pour le moment. Réessayez dans un instant.</span><button type="button" onClick={() => void refetch()} className="font-semibold text-primary underline underline-offset-4">Actualiser</button></section>}
    <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
      <div className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></span><div className="flex min-w-0 flex-1 items-center justify-between gap-2"><p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground sm:text-sm">Conversations clients</p><p className="shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl">{isPending || isError ? "—" : data?.customerChats ?? 0}</p></div></div>
      <div className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-500/10 text-violet-600"><MessagesSquare className="h-5 w-5" /></span><div className="flex min-w-0 flex-1 items-center justify-between gap-2"><p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground sm:text-sm">Conversations d'équipe</p><p className="shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl">{isPending || isError ? "—" : data?.teamChats ?? 0}</p></div></div>
      <div className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600"><Users className="h-5 w-5" /></span><div className="flex min-w-0 flex-1 items-center justify-between gap-2"><p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground sm:text-sm">Membres actifs</p><p className="shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl">{isPending || isError ? "—" : data?.members ?? 0}</p></div></div>
      <div className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-600"><Mail className="h-5 w-5" /></span><div className="flex min-w-0 flex-1 items-center justify-between gap-2"><p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground sm:text-sm">Conversations e-mail</p><p className="shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl">{isPending || isError ? "—" : data?.customerEmails ?? 0}</p></div></div>
      <div className="flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500/10 text-amber-600"><CreditCard className="h-5 w-5" /></span><div className="flex min-w-0 flex-1 items-center justify-between gap-2"><p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground sm:text-sm">Crédits disponibles</p><p className="shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl">{isPending || isError ? "—" : data?.paidCredits ?? 0}</p></div></div>
    </section>
    <section className="space-y-3">
      <div><h2 className="text-lg font-semibold">Votre espace de communication</h2><p className="text-sm text-muted-foreground">Accédez rapidement à vos outils ElooGo Live.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {links.map((item) => <Link key={item.to} to={("/app/$slug/" + item.to) as "/app/$slug/chat-clients" | "/app/$slug/customer-email" | "/app/$slug/live-messages" | "/app/$slug/messages" | "/app/$slug/team"} params={{ slug: tenant.slug }} className="group flex min-w-0 items-start gap-4 rounded-2xl border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md sm:p-5"><span className={"grid h-11 w-11 shrink-0 place-items-center rounded-xl " + item.tone}><item.icon className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="flex items-center gap-2 font-semibold">{item.title}<ArrowUpRight className="h-4 w-4 text-muted-foreground transition group-hover:text-primary" /></span><span className="mt-1 block text-sm leading-5 text-muted-foreground">{item.desc}</span></span></Link>)}
      </div>
    </section>
    <section className="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/[0.04] p-4"><span className="mt-0.5 text-primary"><Headphones className="h-5 w-5" /></span><div><p className="text-sm font-semibold">Le lien de chat public reste disponible</p><p className="mt-1 text-sm leading-5 text-muted-foreground">Continuez à partager votre lien de discussion avec vos clients. Ils pourront vous écrire directement et retrouver leurs échanges.</p></div></section>
  </div>;
}
