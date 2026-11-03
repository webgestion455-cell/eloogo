import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";

/** Single source of truth for what each plan includes (mirrors plans.features in the database). */
export type FeatureKey = "custom_domain" | "delivery_tracking" | "remove_branding" | "finance" | "marketing" | "audit" | "online_payments" | "multi_site" | "priority_support";
export type Features = Partial<Record<FeatureKey, boolean>> & { max_users?: number; commission?: number; plan?: string };

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  custom_domain: "Domaine personnalisé",
  delivery_tracking: "Livraison suivie en direct",
  online_payments: "Paiements en ligne",
  marketing: "Promotions, avis et marketing",
  audit: "Journal d'audit",
  finance: "Module finance (portefeuille, rapprochement)",
  remove_branding: "Sans mention ElooGo",
  multi_site: "Plusieurs espaces / sites",
  priority_support: "Assistance prioritaire",
};

export const PLAN_MATRIX: { code: string; name: string; tagline: string; features: Features }[] = [
  { code: "essentiel", name: "Essentiel", tagline: "Pour démarrer", features: { max_users: 2, commission: 0 } },
  { code: "pro", name: "Pro", tagline: "Pour grandir", features: { max_users: 5, commission: 1.5, custom_domain: true, delivery_tracking: true, online_payments: true, marketing: true, audit: true, finance: true } },
  { code: "business", name: "Business", tagline: "Pour les équipes", features: { max_users: 25, commission: 0, custom_domain: true, delivery_tracking: true, online_payments: true, marketing: true, audit: true, finance: true, remove_branding: true, multi_site: true, priority_support: true } },
];

/** Which dashboard page requires which feature. Pages not listed are available on every plan. */
export const PAGE_FEATURE: Record<string, FeatureKey> = {
  domains: "custom_domain",
  finance: "finance",
  marketing: "marketing",
  audit: "audit",
  delivery: "delivery_tracking",
  driver: "delivery_tracking",
};

/** Fail closed while entitlement data is unavailable: paid routes must not flash open. */
export function isFeatureLocked(features: Features | undefined, feature: FeatureKey) {
  return !features || features[feature] !== true;
}

export function minPlanFor(f: FeatureKey) {
  return PLAN_MATRIX.find((p) => p.features[f])?.name ?? "Pro";
}

export function useTenantFeatures(tenantId: string | undefined) {
  return useQuery({
    enabled: Boolean(tenantId),
    queryKey: ["features", tenantId],
    queryFn: async () => ((await db.rpc("tenant_features", { _tenant: tenantId })).data ?? {}) as Features,
    staleTime: 60_000,
  });
}
