import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowUpRight, Clock3, RefreshCw, Wifi } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

type ServiceStatus = "operational" | "degraded" | "partial_outage" | "major_outage" | "maintenance" | "unknown";
type Probe = { status: ServiceStatus; latencyMs: number | null; checkedAt: string; httpStatus?: number; reason?: string };
type StatusResponse = { checkedAt: string; overall: ServiceStatus; maintenanceActive: boolean; maintenanceMessage: string | null; services: Record<string, Probe>; monitoringNote: string };

const LABELS: Record<string, string> = {
  public_site: "Site public",
  authentication: "Authentification",
  api: "API ElooGo",
  database: "Base de données",
  storage: "Stockage",
};
const STATES: Record<ServiceStatus, { label: string; className: string; description: string }> = {
  operational: { label: "Opérationnel", className: "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", description: "Le contrôle technique vient de répondre normalement." },
  degraded: { label: "Service dégradé", className: "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-300", description: "Le contrôle a répondu, mais un comportement inhabituel a été détecté." },
  partial_outage: { label: "Perturbation partielle", className: "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-300", description: "Une partie du service ne répond pas normalement." },
  major_outage: { label: "Indisponibilité majeure", className: "border-red-600/30 bg-red-500/10 text-red-700 dark:text-red-300", description: "Plusieurs contrôles critiques signalent une indisponibilité." },
  maintenance: { label: "Maintenance en cours", className: "border-blue-600/30 bg-blue-500/10 text-blue-700 dark:text-blue-300", description: "Une maintenance a été activée par l’équipe ElooGo." },
  unknown: { label: "État indisponible", className: "border-border bg-muted text-muted-foreground", description: "Les données de surveillance ne sont pas disponibles." },
};

export const Route = createFileRoute("/status")({
  head: () => ({
    meta: [
      { title: "État des services — ElooGo" },
      { name: "description", content: "État des services ElooGo, mis à jour à partir de contrôles techniques en temps réel." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/status" }],
  }),
  component: Page,
});

function Page() {
  const query = useQuery<StatusResponse>({
    queryKey: ["public-service-status"],
    queryFn: async () => {
      const response = await fetch("/api/public/status", { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
      if (!response.ok) throw new Error("status_unavailable");
      return response.json() as Promise<StatusResponse>;
    },
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: 0,
    retry: 1,
  });
  const data = query.data;
  const overall: ServiceStatus = data?.maintenanceActive ? "maintenance" : data?.overall ?? "unknown";
  const state = STATES[overall];
  return (
    <MarketingLayout>
      <PageHero eyebrow="État des services" title="La disponibilité, en toute transparence." text="Les indicateurs ci-dessous sont recalculés à chaque consultation et actualisés automatiquement pendant votre visite." />
      <section className="mx-auto max-w-5xl px-5 py-10">
        <div className="rounded-3xl border bg-card p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Activity className="h-5 w-5" /></span>
              <div className="min-w-0">
                <h2 className="font-semibold">État général</h2>
                <p className="text-xs text-muted-foreground">{data ? `Dernière vérification : ${new Date(data.checkedAt).toLocaleString()}` : query.isLoading ? "Vérification des services…" : "Impossible de récupérer les données de surveillance."}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold ${state.className}`}>
                <span className={`h-2 w-2 rounded-full ${overall === "operational" ? "bg-emerald-500" : overall === "major_outage" ? "bg-red-500" : overall === "unknown" ? "bg-muted-foreground" : "bg-amber-500"}`} />
                {query.isError ? "Données indisponibles" : state.label}
              </span>
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />Actualiser</Button>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">{query.isError ? "La page n’a pas pu joindre le service de surveillance. Cela ne signifie pas que les services ElooGo sont en panne." : state.description}</p>
          {data?.maintenanceActive && data.maintenanceMessage && <p className="mt-3 rounded-xl border border-blue-600/20 bg-blue-500/5 p-3 text-sm">{data.maintenanceMessage}</p>}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {Object.entries(LABELS).map(([key, label], i) => {
            const item = data?.services[key];
            const status = item?.status ?? "unknown";
            return (
              <Reveal key={key} delay={(i % 2) * 40} className="rounded-2xl border bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2"><Wifi className="h-4 w-4 shrink-0 text-muted-foreground" /><h3 className="font-semibold">{label}</h3></div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATES[status].className}`}>{STATES[status].label}</span>
                </div>
                <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />{item?.latencyMs == null ? "Temps de réponse non mesuré" : `${item.latencyMs} ms`}</div>
                {item?.reason && <p className="mt-2 text-xs leading-5 text-muted-foreground">{item.reason}</p>}
              </Reveal>
            );
          })}
        </div>
        <p className="mt-5 rounded-xl border bg-muted/40 p-4 text-xs leading-5 text-muted-foreground">{data?.monitoringNote ?? "Aucune donnée de surveillance disponible. Aucun état positif n’est supposé sans contrôle."} Actualisation automatique toutes les 15 secondes lorsque la page est ouverte. La supervision couvre les points techniques listés ci-dessus et ne simule pas les transactions réelles.</p>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-6 text-sm"><span className="text-muted-foreground">Un problème vous empêche d’utiliser ElooGo ?</span><Button asChild variant="outline" className="rounded-full"><Link to="/contact">Contacter l’assistance <ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button></div>
      </section>
    </MarketingLayout>
  );
}
