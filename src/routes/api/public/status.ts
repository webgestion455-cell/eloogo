import { createFileRoute } from "@tanstack/react-router";

type Probe = { status: "operational" | "degraded" | "partial_outage" | "major_outage" | "unknown"; latencyMs: number | null; checkedAt: string; httpStatus?: number; reason?: string };

async function probe(url: string, key?: string): Promise<Probe> {
  const checkedAt = new Date().toISOString();
  const started = Date.now();
  try {
    const headers = key ? { apikey: key, Authorization: `Bearer ${key}` } : undefined;
    const response = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(5000), redirect: "manual" });
    const latencyMs = Date.now() - started;
    const status = response.status >= 200 && response.status < 400 ? "operational" : response.status < 500 ? "degraded" : "major_outage";
    return { status, latencyMs, checkedAt, httpStatus: response.status };
  } catch {
    return { status: "major_outage", latencyMs: Date.now() - started, checkedAt, reason: "Le contrôle réseau n’a pas abouti." };
  }
}

export const Route = createFileRoute("/api/public/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const supabaseUrl = process.env["SUPABASE_URL"];
        const publicKey = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
        const [website, auth, database, storage] = await Promise.all([
          probe(`${origin}/`),
          supabaseUrl && publicKey ? probe(`${supabaseUrl}/auth/v1/health`, publicKey) : Promise.resolve({ status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Configuration de contrôle absente." } as Probe),
          supabaseUrl && publicKey ? probe(`${supabaseUrl}/rest/v1/`, publicKey) : Promise.resolve({ status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Configuration de contrôle absente." } as Probe),
          supabaseUrl && publicKey ? probe(`${supabaseUrl}/storage/v1/`, publicKey) : Promise.resolve({ status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Configuration de contrôle absente." } as Probe),
        ]);
        const combine = (a: Probe, b: Probe): Probe => {
          const status = a.status === "major_outage" && b.status === "major_outage" ? "major_outage"
            : a.status === "operational" && b.status === "operational" ? "operational"
            : a.status === "unknown" || b.status === "unknown" ? "unknown" : "partial_outage";
          return { status, latencyMs: a.latencyMs === null || b.latencyMs === null ? null : Math.max(a.latencyMs, b.latencyMs), checkedAt: new Date().toISOString() };
        };
        const services = {
          public_site: website,
          authentication: auth,
          dashboard: combine(website, database),
          api: { status: "operational", latencyMs: 0, checkedAt: new Date().toISOString(), reason: "Le point de contrôle API répond." } as Probe,
          live_messaging: { status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Aucun contrôle synthétique indépendant n’est encore configuré." } as Probe,
          payments: { status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "La présence de clés ne prouve pas qu’un paiement réel serait accepté." } as Probe,
          notifications: { status: "unknown", latencyMs: null, checkedAt: new Date().toISOString(), reason: "Aucun contrôle de livraison indépendant n’est encore configuré." } as Probe,
          storage,
        };
        const hasMajor = Object.values(services).some((x) => x.status === "major_outage");
        const hasPartial = Object.values(services).some((x) => x.status === "partial_outage" || x.status === "degraded");
        const overall = hasMajor ? "major_outage" : hasPartial ? "partial_outage" : "unknown";
        return Response.json({ checkedAt: new Date().toISOString(), overall, services, monitoringNote: "Les services sans contrôle indépendant sont affichés comme non vérifiés, jamais comme opérationnels par défaut." }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
