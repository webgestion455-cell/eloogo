import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { formatDateTime, sanitizeTechnicalReferences } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";

function safeAuditValue(value: unknown): string {
  return sanitizeTechnicalReferences(String(value ?? ""), "fr")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, "adresse masquée")
    .replace(/\\b[0-9a-f]{8}-[0-9a-f-]{27,}\\b/gi, "identifiant masqué")
    .replace(/\\b[0-9a-f]{12,}\\b/gi, "référence masquée")
    .replace(/\\+?\\d[\\d\\s().-]{7,}\\d/g, "coordonnée masquée")
    .slice(0, 100);
}

function safeAuditSummary(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Détails masqués";
  const entries = Object.entries(value as Record<string, unknown>).filter(([key, item]) =>
    !/(^id$|_id$|uuid|token|secret|email|phone|iban|endpoint|authorization|credential|ip_address|user_agent)/i.test(key)
    && (typeof item === "string" || typeof item === "number" || typeof item === "boolean")
  ).slice(0, 5);
  if (!entries.length) return "Détails masqués";
  return entries.map(([key, item]) => `${key.replace(/_/g, " ")} : ${safeAuditValue(item)}`).join(" · ");
}

export const Route = createFileRoute("/_authenticated/app/$slug/audit")({
  head: () => ({ meta: [{ title: "Journal d'audit — ElooGo" }, { name: "description", content: "Actions sensibles." }, { property: "og:title", content: "Journal d'audit — ElooGo" }, { property: "og:description", content: "Actions sensibles." }] }),
  component: Audit,
});

function Audit() {
  const { tenant, can } = useTenant();
  const { data } = useQuery({
    queryKey: ["audit", tenant.id],
    queryFn: async () => (await db.from("audit_logs").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(200)).data ?? [],
  });
  if (!can("audit.view")) return <Forbidden />;
  return (
    <>
      <PageHeader title="Journal d'audit" desc="Les 200 dernières actions sensibles de votre espace." />
      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <table className="w-full min-w-[600px] text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Date</th><th className="p-3">Action</th><th className="p-3">Élément</th><th className="p-3">Auteur</th><th className="p-3">Détails</th></tr></thead>
          <tbody className="divide-y">
            {data?.map((l) => <tr key={l.id}><td className="p-3 whitespace-nowrap">{formatDateTime(l.created_at)}</td><td className="p-3 font-medium">{l.action}</td><td className="p-3">{l.entity}</td><td className="p-3 font-mono text-xs">{l.actor_id ? "Utilisateur autorisé" : "Système"}</td><td className="max-w-xs truncate p-3 text-xs text-muted-foreground">{safeAuditSummary(l.details)}</td></tr>)}
          </tbody>
        </table>
      </div>
    </>
  );
}
