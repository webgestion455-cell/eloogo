import { createFileRoute } from "@tanstack/react-router";

type ServiceStatus = "operational" | "degraded" | "partial_outage" | "major_outage" | "maintenance" | "unknown";
type Probe = { status: ServiceStatus; latencyMs: number | null; checkedAt: string; httpStatus?: number; reason?: string };

async function probe(url: string, key?: string): Promise<Probe> {
  const checkedAt = new Date().toISOString();
  const started = Date.now();
  try {
    const headers = key ? { apikey: key, Authorization: `Bearer ${key}` } : undefined;
    const response = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(4500), redirect: "manual", cache: "no-store" });
    const latencyMs = Date.now() - started;
    const status: ServiceStatus = response.status >= 500 ? "major_outage" : response.status >= 400 ? "degraded" : "operational";
    return { status, latencyMs, checkedAt, httpStatus: response.status };
  } catch {
    return { status: "degraded", latencyMs: Date.now() - started, checkedAt, reason: "Le contrôle réseau n’a pas obtenu de réponse. Une vérification suivante permettra de confirmer l’état." };
  }
}

function combine(a: Probe, b: Probe): Probe {
  const status: ServiceStatus = a.status === "major_outage" || b.status === "major_outage" ? "major_outage"
    : a.status === "degraded" || b.status === "degraded" || a.status === "partial_outage" || b.status === "partial_outage" ? "partial_outage"
    : a.status === "unknown" || b.status === "unknown" ? "unknown" : "operational";
  return { status, latencyMs: a.latencyMs == null || b.latencyMs == null ? null : Math.max(a.latencyMs, b.latencyMs), checkedAt: new Date().toISOString() };
}

export const Route = createFileRoute("/api/public/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const requestStarted = Date.now();
        const origin = new URL(request.url).origin;
        const supabaseUrl = process.env["SUPABASE_URL"];
        const publicKey = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
        const [website, auth, database, storage] = await Promise.all([
          probe(`${origin}/`),
          supabaseUrl && publicKey ? probe(`${supabaseUrl}/auth/v1/health`, publicKey) : Promise.resolve({ status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Contrôle non configuré." } as Probe),
          supabaseUrl && publicKey ? probe(`${supabaseUrl}/rest/v1/`, publicKey) : Promise.resolve({ status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Contrôle non configuré." } as Probe),
          supabaseUrl && publicKey ? probe(`${supabaseUrl}/storage/v1/`, publicKey) : Promise.resolve({ status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Contrôle non configuré." } as Probe),
        ]);

        let maintenanceMessage: string | null = null;
        let maintenanceActive = false;
        const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
        if (supabaseUrl && serviceRoleKey) {
          try {
            const response = await fetch(
              `${supabaseUrl}/rest/v1/platform_settings?id=eq.1&select=maintenance,maintenance_message`,
              { headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` }, signal: AbortSignal.timeout(3500), cache: "no-store" },
            );
            if (response.ok) {
              const rows = await response.json() as { maintenance?: boolean; maintenance_message?: string | null }[];
              maintenanceActive = rows[0]?.maintenance === true;
              maintenanceMessage = rows[0]?.maintenance_message ?? null;
            }
          } catch { /* Maintenance is reported only when the setting can be read. */ }
        }

        // The endpoint is executing this request, so this response is a real API liveness check.
        const api: Probe = { status: "operational", latencyMs: Date.now() - requestStarted, checkedAt: new Date().toISOString(), httpStatus: 200, reason: "Le point de contrôle API répond à cette requête." };
        const services = { public_site: website, authentication: auth, api, database, storage };
        const critical = [website, auth, api, database, storage];
        const majorCount = critical.filter((item) => item.status === "major_outage").length;
        const hasPartial = critical.some((item) => item.status === "degraded" || item.status === "partial_outage");
        const hasUnknown = critical.some((item) => item.status === "unknown");
        const overall: ServiceStatus = majorCount >= 2 ? "major_outage"
          : majorCount === 1 ? "partial_outage"
          : hasPartial ? "degraded"
          : hasUnknown ? "unknown" : "operational";

        return Response.json({
          checkedAt: new Date().toISOString(),
          overall,
          maintenanceActive,
          maintenanceMessage,
          services,
          monitoringNote: "Chaque consultation déclenche de nouveaux contrôles HTTP du site et des services Supabase. Une indisponibilité majeure n’est déclarée qu’après plusieurs échecs critiques ; une réponse de surveillance manquante n’est jamais assimilée à une panne générale.",
        }, { headers: { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache", Expires: "0" } });
      },
    },
  },
});
