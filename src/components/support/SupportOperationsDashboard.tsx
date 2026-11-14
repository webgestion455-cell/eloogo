import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2, Clock3, History, Timer, Users } from "lucide-react";
import { db } from "@/lib/db";

const dbAny = db as any;
type SupportCase = {
  id: string; subject: string; status: string; priority: string; assigned_to: string | null;
  created_at: string; last_message_at: string; first_response_at: string | null;
  first_response_due_at: string | null; resolution_due_at: string | null; resolved_at: string | null;
  tenant?: { name?: string } | null;
};
type AssignmentEvent = {
  id: string; conversation_id: string; actor_id: string | null;
  previous_assignee: string | null; new_assignee: string | null;
  previous_status: string | null; new_status: string | null;
  event_type: string; created_at: string;
};
type Agent = { user_id: string; display_name: string; professional_title: string; role: string };

function dateLabel(value: string | null) {
  if (!value) return "Non défini";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Non défini" : new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
function slaState(due: string | null, completed: string | null) {
  if (completed) return due && new Date(completed).getTime() > new Date(due).getTime() ? { label: "Réalisé en retard", tone: "text-destructive bg-destructive/10", icon: AlertTriangle } : { label: "Respecté", tone: "text-emerald-700 bg-emerald-500/10", icon: CheckCircle2 };
  if (!due) return { label: "À calculer", tone: "text-muted-foreground bg-muted", icon: Clock3 };
  if (new Date(due).getTime() < Date.now()) return { label: "En dépassement", tone: "text-destructive bg-destructive/10", icon: AlertTriangle };
  return { label: "Dans les délais", tone: "text-sky-700 bg-sky-500/10", icon: Timer };
}
function SlaPill({ due, completed }: { due: string | null; completed: string | null }) {
  const state = slaState(due, completed);
  const Icon = state.icon;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium ${state.tone}`}><Icon className="h-3 w-3"/>{state.label}</span>;
}

export function SupportOperationsDashboard() {
  const cases = useQuery({
    queryKey: ["support-operations-cases"],
    meta: { liveUpdates: true },
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_conversations")
        .select("id,subject,status,priority,assigned_to,created_at,last_message_at,first_response_at,first_response_due_at,resolution_due_at,resolved_at,tenant:tenants(name)")
        .order("last_message_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as SupportCase[];
    },
  });
  const events = useQuery({
    queryKey: ["support-operations-assignment-events"],
    queryFn: async () => {
      const { data, error } = await dbAny.from("eloogo_support_assignment_events")
        .select("id,conversation_id,actor_id,previous_assignee,new_assignee,previous_status,new_status,event_type,created_at")
        .order("created_at", { ascending: false }).limit(40);
      if (error) throw error;
      return (data ?? []) as AssignmentEvent[];
    },
  });
  const agents = useQuery({
    queryKey: ["platform-support-agents"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("list_platform_support_agents");
      if (error) throw error;
      return (data ?? []) as Agent[];
    },
  });
  const rows = cases.data ?? [];
  const open = rows.filter(item => item.status !== "resolved");
  const responseOverdue = open.filter(item => !item.first_response_at && item.first_response_due_at && new Date(item.first_response_due_at).getTime() < Date.now()).length;
  const resolutionOverdue = open.filter(item => item.resolution_due_at && new Date(item.resolution_due_at).getTime() < Date.now()).length;
  const agentName = (id: string | null) => id ? agents.data?.find(agent => agent.user_id === id)?.display_name ?? "Collaborateur" : "File de l’équipe";
  const caseName = (id: string) => rows.find(item => item.id === id)?.subject ?? "Demande de support";

  if (cases.isLoading) return <div className="grid min-h-48 place-items-center text-sm text-muted-foreground"><Activity className="mr-2 h-5 w-5 animate-pulse"/>Chargement du pilotage…</div>;
  if (cases.isError) return <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">Impossible de charger les indicateurs SLA. Vérifiez les autorisations puis réessayez.</div>;

  return <div className="space-y-5">
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <article className="rounded-2xl border bg-background p-4"><Activity className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">Demandes ouvertes</p><p className="mt-1 text-2xl font-semibold tabular-nums">{open.length}</p></article>
      <article className="rounded-2xl border bg-background p-4"><AlertTriangle className="h-5 w-5 text-destructive"/><p className="mt-3 text-xs text-muted-foreground">Première réponse en retard</p><p className="mt-1 text-2xl font-semibold tabular-nums">{responseOverdue}</p></article>
      <article className="rounded-2xl border bg-background p-4"><Clock3 className="h-5 w-5 text-amber-600"/><p className="mt-3 text-xs text-muted-foreground">Résolution en retard</p><p className="mt-1 text-2xl font-semibold tabular-nums">{resolutionOverdue}</p></article>
      <article className="rounded-2xl border bg-background p-4"><CheckCircle2 className="h-5 w-5 text-emerald-600"/><p className="mt-3 text-xs text-muted-foreground">Demandes résolues (chargées)</p><p className="mt-1 text-2xl font-semibold tabular-nums">{rows.filter(item => item.status === "resolved").length}</p></article>
    </section>
    <section className="overflow-hidden rounded-2xl border bg-background">
      <div className="flex items-center gap-2 border-b p-4"><Timer className="h-5 w-5 text-primary"/><div><h3 className="font-semibold">Suivi des engagements SLA</h3><p className="text-xs text-muted-foreground">Délais calculés côté serveur selon la priorité, en UTC.</p></div></div>
      {rows.length ? <div className="divide-y">{rows.slice(0, 100).map(item => <article key={item.id} className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
        <div className="min-w-0"><p className="truncate text-sm font-semibold">{item.subject}</p><p className="mt-1 truncate text-xs text-muted-foreground">{item.tenant?.name ?? "Entreprise"} · {agentName(item.assigned_to)} · {item.priority}</p></div>
        <div className="space-y-1"><p className="text-[11px] text-muted-foreground">Première réponse · échéance {dateLabel(item.first_response_due_at)}</p><SlaPill due={item.first_response_due_at} completed={item.first_response_at}/></div>
        <div className="space-y-1"><p className="text-[11px] text-muted-foreground">Résolution · échéance {dateLabel(item.resolution_due_at)}</p><SlaPill due={item.resolution_due_at} completed={item.resolved_at}/></div>
      </article>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">Aucune demande de support à afficher.</p>}
    </section>
    <section className="overflow-hidden rounded-2xl border bg-background">
      <div className="flex items-center gap-2 border-b p-4"><History className="h-5 w-5 text-primary"/><div><h3 className="font-semibold">Historique des affectations et statuts</h3><p className="text-xs text-muted-foreground">Journal ajouté automatiquement à chaque changement.</p></div></div>
      {events.isError ? <p role="alert" className="p-4 text-sm text-destructive">L’historique n’est pas disponible pour le moment.</p> : events.isLoading ? <p className="p-4 text-sm text-muted-foreground">Chargement de l’historique…</p> : events.data?.length ? <div className="divide-y">{events.data.map(event => <article key={event.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="truncate text-sm font-medium">{caseName(event.conversation_id)}</p><p className="text-xs text-muted-foreground">{event.event_type === "assigned" ? `Affectation : ${agentName(event.previous_assignee)} → ${agentName(event.new_assignee)}` : event.event_type === "unassigned" ? "Demande remise dans la file de l’équipe" : `Statut : ${event.previous_status ?? "—"} → ${event.new_status ?? "—"}`}</p></div><p className="shrink-0 text-xs text-muted-foreground">{dateLabel(event.created_at)}</p></article>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">Aucun changement enregistré pour le moment.</p>}
    </section>
    <p className="text-xs text-muted-foreground">Les échéances affichées sont des objectifs de suivi. Les règles actuelles sont : urgent 1 h / 4 h, élevé 2 h / 8 h, normal 4 h / 24 h, faible 8 h / 72 h. Les alertes automatiques et les horaires ouvrés nécessitent une politique de notification dédiée.</p>
  </div>;
}
