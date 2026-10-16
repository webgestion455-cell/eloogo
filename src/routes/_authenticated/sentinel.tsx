import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity, AlertTriangle, ArrowLeft, CheckCircle2, Clock3, ExternalLink,
  LockKeyhole, Radar, RefreshCw, ShieldAlert, ShieldCheck, XCircle,
} from "lucide-react";
import { MfaGate } from "@/components/security/MfaGate";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";

export const Route = createFileRoute("/_authenticated/sentinel")({
  head: () => ({
    meta: [
      { title: "Security Sentinel — ElooGo Super Admin" },
      { name: "description", content: "Centre de sécurité interne ElooGo." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <MfaGate><SentinelPage /></MfaGate>,
});

type SentinelFinding = {
  finding_key: string;
  title: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  confidence: "high" | "medium" | "low";
  status: "open" | "acknowledged" | "resolved" | "accepted";
  description: string;
  source: string;
  first_seen_at: string;
  last_seen_at: string;
  resolution_note: string | null;
};

type SentinelScan = {
  scanner: string;
  source: string;
  status: "running" | "passed" | "warning" | "failed";
  started_at: string;
  completed_at: string | null;
  commit_sha: string | null;
  report_url: string | null;
  summary: Record<string, unknown>;
};

type SentinelOverview = {
  generated_at: string;
  summary: {
    open: number;
    acknowledged: number;
    resolved: number;
    accepted: number;
    high_or_critical: number;
    last_scan_at: string | null;
  };
  findings: SentinelFinding[];
  scans: SentinelScan[];
};

const severityLabel: Record<SentinelFinding["severity"], string> = {
  critical: "Critique", high: "Élevée", medium: "Moyenne", low: "Faible", info: "Information",
};
const statusLabel: Record<SentinelFinding["status"], string> = {
  open: "À traiter", acknowledged: "En cours", resolved: "Résolu", accepted: "Accepté avec justification",
};
const severityClass: Record<SentinelFinding["severity"], string> = {
  critical: "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
  high: "border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200",
  medium: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  low: "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
  info: "border-border bg-muted text-muted-foreground",
};
const statusClass: Record<SentinelFinding["status"], string> = {
  open: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  acknowledged: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  resolved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  accepted: "bg-muted text-muted-foreground",
};
const fmtDate = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—";

function SentinelPage() {
  const admin = useQuery({
    queryKey: ["sentinel-admin-check"],
    queryFn: async () => {
      const { data, error } = await db.rpc("claim_platform_admin");
      if (error) throw error;
      return data === true;
    },
    staleTime: 30_000,
  });

  const overview = useQuery({
    queryKey: ["sentinel-overview"],
    enabled: admin.data === true,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("sentinel_admin_overview");
      if (error) throw error;
      return data as unknown as SentinelOverview;
    },
  });

  if (admin.isLoading) {
    return <main className="grid min-h-screen place-items-center p-6 text-sm text-muted-foreground">Vérification des droits Super Admin…</main>;
  }

  if (admin.isError || admin.data !== true) {
    return (
      <main className="grid min-h-screen place-items-center bg-background p-6">
        <section className="w-full max-w-md rounded-3xl border bg-card p-8 text-center shadow-sm">
          <LockKeyhole className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="mt-4 text-2xl font-semibold">Accès Super Admin requis</h1>
          <p className="mt-2 text-sm text-muted-foreground">Ce centre est privé. Votre session doit posséder le rôle administrateur de la plateforme.</p>
          <Button asChild className="mt-6 rounded-xl"><Link to="/admin">Ouvrir l’administration</Link></Button>
        </section>
      </main>
    );
  }

  const data = overview.data;
  const findings = data?.findings ?? [];
  const scans = data?.scans ?? [];

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-center">
          <div>
            <Link to="/admin" className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Super Admin</Link>
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-950 text-white dark:bg-white dark:text-slate-950"><Radar className="h-6 w-6" /></span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">ElooGo · Sécurité interne</p>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Security Sentinel</h1>
              </div>
            </div>
            <p className="mt-3 max-w-2xl text-sm text-muted-foreground">Surveillance des risques, suivi des scans et registre des corrections. Les données sont réservées au Super Admin et ne sont jamais exposées aux espaces clients.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="https://github.com/webgestion455-cell/eloogo/actions/workflows/security-baseline.yml" target="_blank" rel="noreferrer" className="inline-flex items-center justify-center rounded-xl border px-4 py-2 text-sm font-medium hover:bg-muted">
              <ExternalLink className="mr-2 h-4 w-4" /> Gérer les scans
            </a>
            <Button variant="outline" className="rounded-xl" onClick={() => void overview.refetch()} disabled={overview.isFetching}>
              <RefreshCw className={`mr-2 h-4 w-4 ${overview.isFetching ? "animate-spin" : ""}`} /> Actualiser
            </Button>
          </div>
        </header>

        {overview.isError && (
          <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div><p className="font-semibold">Le registre Sentinel n’a pas pu être chargé.</p><p className="mt-1">Vérifie que la migration Sentinel est appliquée et que ta session possède toujours le rôle Super Admin.</p></div>
          </div>
        )}

        {overview.isLoading && <div className="rounded-2xl border p-6 text-sm text-muted-foreground">Chargement du registre de sécurité…</div>}

        {data && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Metric icon={<AlertTriangle className="h-5 w-5" />} label="Constats ouverts" value={data.summary.open} detail="À examiner ou corriger" tone="warning" />
              <Metric icon={<ShieldAlert className="h-5 w-5" />} label="Priorité haute / critique" value={data.summary.high_or_critical} detail="Constats ouverts uniquement" tone="danger" />
              <Metric icon={<CheckCircle2 className="h-5 w-5" />} label="Corrections clôturées" value={data.summary.resolved} detail="Avec note de résolution" tone="success" />
              <Metric icon={<Activity className="h-5 w-5" />} label="Scans enregistrés" value={scans.length} detail={`Dernier scan : ${fmtDate(data.summary.last_scan_at)}`} tone="neutral" />
            </section>

            <section className="grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.85fr)]">
              <div className="min-w-0 overflow-hidden rounded-2xl border bg-card">
                <div className="flex items-center justify-between gap-3 border-b p-5">
                  <div><h2 className="font-semibold">Registre des constats</h2><p className="mt-1 text-xs text-muted-foreground">{findings.length} constats conservés dans le registre privé</p></div>
                  <ShieldCheck className="h-5 w-5 text-muted-foreground" />
                </div>
                <div className="divide-y">
                  {findings.map((finding) => (
                    <article key={finding.finding_key} className="space-y-3 p-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-muted px-2 py-1 text-xs font-semibold">{finding.finding_key}</code>
                        <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${severityClass[finding.severity]}`}>{severityLabel[finding.severity]}</span>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusClass[finding.status]}`}>{statusLabel[finding.status]}</span>
                      </div>
                      <h3 className="font-semibold leading-snug">{finding.title}</h3>
                      <p className="text-sm leading-relaxed text-muted-foreground">{finding.description}</p>
                      {finding.resolution_note && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"><span className="font-semibold">Résolution / justification :</span> {finding.resolution_note}</p>}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>Source : {finding.source}</span><span>Dernière observation : {fmtDate(finding.last_seen_at)}</span></div>
                    </article>
                  ))}
                  {findings.length === 0 && <div className="p-8 text-center text-sm text-muted-foreground">Aucun constat enregistré.</div>}
                </div>
              </div>

              <aside className="space-y-6">
                <div className="overflow-hidden rounded-2xl border bg-card">
                  <div className="border-b p-5"><h2 className="font-semibold">Historique des scans</h2><p className="mt-1 text-xs text-muted-foreground">Les scans sont enregistrés avec leur commit et leur rapport source.</p></div>
                  <div className="divide-y">
                    {scans.map((scan, index) => (
                      <div key={`${scan.scanner}-${scan.started_at}-${index}`} className="space-y-2 p-5">
                        <div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold">{scan.scanner}</p><ScanStatus status={scan.status} /></div>
                        <p className="text-xs text-muted-foreground">{scan.source} · démarré le {fmtDate(scan.started_at)}</p>
                        {scan.commit_sha && <p className="break-all font-mono text-[11px] text-muted-foreground">Commit : {scan.commit_sha.slice(0, 12)}</p>}
                        {scan.summary && <p className="text-xs text-muted-foreground">{typeof scan.summary.urls_crawled === "number" ? `${scan.summary.urls_crawled} URL explorées · ` : ""}{typeof scan.summary.pass === "number" ? `${scan.summary.pass} contrôles passés · ` : ""}{typeof scan.summary.warn_types === "number" ? `${scan.summary.warn_types} catégories d’avertissement · ` : ""}{typeof scan.summary.fail === "number" ? `${scan.summary.fail} échec` : ""}</p>}
                        {scan.report_url && <a href={scan.report_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4">Rapport GitHub <ExternalLink className="h-3.5 w-3.5" /></a>}
                      </div>
                    ))}
                  </div>
                  <div className="border-t p-4 text-xs text-muted-foreground"><Clock3 className="mr-1 inline h-3.5 w-3.5" /> Actualisation des données du registre toutes les 60 secondes.</div>
                </div>

                <div className="rounded-2xl border bg-card p-5">
                  <h2 className="font-semibold">Accès et confidentialité</h2>
                  <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                    <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> Lecture autorisée uniquement aux comptes Super Admin vérifiés côté base.</li>
                    <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> Stockage privé non exposé aux rôles client.</li>
                    <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> Consultation du tableau journalisée.</li>
                  </ul>
                  <p className="mt-4 rounded-xl bg-muted p-3 text-xs leading-relaxed text-muted-foreground">Les avertissements compatibles/non applicables restent explicitement justifiés. Le scan passif n’équivaut pas à un test d’intrusion authentifié ou à une preuve d’absence de vulnérabilité.</p>
                </div>
              </aside>
            </section>

            <p className="text-xs text-muted-foreground">Données du registre générées le {fmtDate(data.generated_at)}. Ce centre affiche le dernier état ingéré; les résultats d’un nouveau scan apparaissent après enregistrement de son rapport.</p>
          </>
        )}
      </div>
    </main>
  );
}

function Metric({ icon, label, value, detail, tone }: { icon: ReactNode; label: string; value: number; detail: string; tone: "warning" | "danger" | "success" | "neutral" }) {
  const tones = {
    warning: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
    danger: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-200",
    success: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
    neutral: "bg-muted text-foreground",
  };
  return <div className="rounded-2xl border bg-card p-5"><div className="flex items-start justify-between gap-3"><p className="text-sm text-muted-foreground">{label}</p><span className={`grid h-9 w-9 place-items-center rounded-xl ${tones[tone]}`}>{icon}</span></div><p className="mt-4 text-3xl font-bold tracking-tight tabular-nums">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>;
}

function ScanStatus({ status }: { status: SentinelScan["status"] }) {
  const values = {
    running: { label: "En cours", className: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200", icon: <Activity className="h-3 w-3" /> },
    passed: { label: "Réussi", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200", icon: <CheckCircle2 className="h-3 w-3" /> },
    warning: { label: "Avertissements", className: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200", icon: <AlertTriangle className="h-3 w-3" /> },
    failed: { label: "Échec", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200", icon: <XCircle className="h-3 w-3" /> },
  };
  const item = values[status];
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${item.className}`}>{item.icon}{item.label}</span>;
}
