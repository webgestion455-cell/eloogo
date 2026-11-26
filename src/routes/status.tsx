import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowUpRight, Clock3, RefreshCw } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

type ServiceStatus = "operational" | "degraded" | "partial_outage" | "major_outage" | "maintenance" | "unknown";
type Probe = { status: ServiceStatus; latencyMs: number | null; checkedAt: string; httpStatus?: number; reason?: string };
type StatusResponse = { checkedAt: string; overall: ServiceStatus; services: Record<string, Probe>; monitoringNote: string };

const LABELS: Record<string, string> = {
  public_site: "Site public",
  authentication: "Authentification",
  dashboard: "Dashboard",
  api: "API",
  live_messaging: "Messagerie ElooGo Live",
  payments: "Paiements",
  notifications: "Notifications",
  storage: "Stockage",
};
const STATES: Record<ServiceStatus, { label: string; className: string }> = {
  operational: { label: "Opérationnel", className: "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  degraded: { label: "Dégradation du service", className: "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  partial_outage: { label: "Interruption partielle", className: "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  major_outage: { label: "Interruption majeure", className: "border-red-600/30 bg-red-500/10 text-red-700 dark:text-red-300" },
  maintenance: { label: "Maintenance programmée", className: "border-blue-600/30 bg-blue-500/10 text-blue-700 dark:text-blue-300" },
  unknown: { label: "Surveillance non disponible", className: "border-border bg-muted text-muted-foreground" },
};

export const Route = createFileRoute("/status")({
  head: () => ({
    meta: [
      { title: "État des services — ElooGo" },
      { name: "description", content: "Consultez les contrôles de disponibilité des services ElooGo et les informations de surveillance." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/status" }],
  }),
  component: Page,
});

function Page() {
  const query = useQuery<StatusResponse>({
    queryKey: ["public-service-status"],
    queryFn: async () => {
      const response = await fetch("/api/public/status", { cache: "no-store" });
      if (!response.ok) throw new Error("status_unavailable");
      return response.json() as Promise<StatusResponse>;
    },
    refetchInterval: 60_000,
    retry: 1,
  });
  const data = query.data;
  return (
    <MarketingLayout>
      <PageHero eyebrow="État des services" title="La transparence sur la disponibilité." text="Consultez les contrôles techniques réellement exécutés. Les composants sans surveillance indépendante restent explicitement non vérifiés." />
      <section className="mx-auto max-w-5xl px-5 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><Activity className="h-5 w-5" /></span>
            <div><h2 className="font-semibold">État général</h2><p className="text-xs text-muted-foreground">{data ? `Dernier contrôle : ${new Date(data.checkedAt).toLocaleString()}` : query.isLoading ? "Contrôles en cours…" : "Contrôles indisponibles"}</p></div>
          </div>
          <div className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${STATES[data?.overall ?? "unknown"].className}`}>{STATES[data?.overall ?? "unknown"].label}</div>
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />Actualiser</Button>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {Object.entries(LABELS).map(([key, label], i) => {
            const item = data?.services[key];
            const status = item?.status ?? "unknown";
            return (
              <Reveal key={key} delay={(i % 2) * 50} className="rounded-2xl border bg-card p-5">
                <div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{label}</h3><span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATES[status].className}`}>{STATES[status].label}</span></div>
                <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />{item?.latencyMs === null || item?.latencyMs === undefined ? "Temps de réponse non mesuré" : `${item.latencyMs} ms`}</div>
                {item?.reason && <p className="mt-2 text-xs leading-5 text-muted-foreground">{item.reason}</p>}
              </Reveal>
            );
          })}
        </div>
        <p className="mt-5 rounded-xl border border-amber-600/20 bg-amber-500/5 p-4 text-xs leading-5 text-muted-foreground">{data?.monitoringNote ?? "Aucune donnée de surveillance n’a pu être récupérée. Aucun service n’est déclaré opérationnel sans contrôle."} Les contrôles sont exécutés à l’ouverture de cette page puis actualisés périodiquement. Ils ne remplacent pas une supervision continue indépendante.</p>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-6 text-sm"><span className="text-muted-foreground">Une anomalie vous empêche d’utiliser ElooGo ?</span><Button asChild variant="outline" className="rounded-full"><Link to="/contact">Contacter l’assistance <ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button></div>
      </section>
    </MarketingLayout>
  );
}
