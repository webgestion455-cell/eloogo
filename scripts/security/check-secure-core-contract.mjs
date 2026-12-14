import { readFileSync } from "node:fs";

const files = {
  server: "src/server.ts",
  auth: "src/integrations/supabase/auth-middleware.ts",
  securityAudit: "src/lib/server/security-audit.ts",
  marketplaceCheckout: "src/modules/marketplace/checkout.service.server.ts",
  secureCoreMigration: "supabase/migrations/20261214100000_secure_core_runtime_audit_and_marketplace_idempotency.sql",
  legacyDigestMigration: "supabase/migrations/20261214110000_secure_core_checkout_legacy_digest_fallback.sql",
  auditAppendOnlyMigration: "supabase/migrations/20261214120000_secure_core_audit_append_only.sql",
  authorization: "src/lib/server/authorization.ts",
  marketplaceAdmin: "src/modules/marketplace/admin.service.server.ts",
  marketplaceSellerWorkspace: "src/modules/marketplace/seller.workspace.service.server.ts",
  marketplaceSellerOnboarding: "src/modules/marketplace/seller.service.server.ts",
  marketplaceProducts: "src/modules/marketplace/product.service.server.ts",
  marketplaceMedia: "src/modules/marketplace/media.service.server.ts",
  marketplaceShipping: "src/modules/marketplace/shipping.service.server.ts",
  marketplacePayouts: "src/modules/marketplace/returns-payouts.service.server.ts",
  marketplaceSellerApplications: "src/modules/marketplace/seller.application.service.server.ts",
  fraudReviewRoute: "src/routes/api.internal.fraud-review.ts",
  fraudReviewMigration: "supabase/migrations/20261214104500_atomic_fraud_assessment_review.sql",
  sentinelRoute: "src/routes/_authenticated/sentinel.tsx",
  sentinelSchema: "supabase/migrations/20261016225153_security_sentinel_private_center.sql",
  sentinelDeny: "supabase/migrations/20261016225254_security_sentinel_explicit_deny_policies.sql",
  tenantGuard: "supabase/migrations/20261018170000_security_audit_remediations.sql",
  triggerCleanup: "supabase/migrations/20261214090000_security_sentinel_remove_duplicate_tenant_identity_trigger.sql",
  rustCore: "crates/eloogo-secure-core/src/lib.rs",
};

const source = Object.fromEntries(
  Object.entries(files).map(([key, path]) => [key, readFileSync(path, "utf8")]),
);
const requirements = [
  ["server", "X-Content-Type-Options"],
  ["server", "X-Frame-Options"],
  ["server", "Content-Security-Policy"],
  ["server", "private, no-store"],
  ["server", "object-src 'none'"],
  ["server", "frame-ancestors 'self'"],
  ["auth", "supabase.auth.getClaims(token)"],
  ["auth", "data.claims.sub"],
  ["auth", "evaluateSecureAuthorization"],
  ["auth", "recordSecureAuditEvent"],
  ["securityAudit", "validateSecureAuditEvent"],
  ["securityAudit", "secure_core_audit_events"],
  ["marketplaceCheckout", "evaluateSecureIdempotency"],
  ["marketplaceCheckout", "evaluateSecureAuthorization"],
  ["marketplaceCheckout", "secureRequestDigest"],
  ["secureCoreMigration", "mp_checkout_idempotency"],
  ["secureCoreMigration", "request_digest is distinct from v_digest"],
  ["legacyDigestMigration", "extensions.digest"],
  ["legacyDigestMigration", "sha256"],
  ["auditAppendOnlyMigration", "secure_core_audit_events_append_only"],
  ["auditAppendOnlyMigration", "grant select, insert on table public.secure_core_audit_events to service_role"],
  ["authorization", 'claims.aal === "aal2"'],
  ["authorization", "authorizeAuthenticatedSession"],
  ["authorization", "authorizePlatformAdmin"],
  ["authorization", "await verifiedClaims(db, token)"],
  ["marketplaceAdmin", "authorizePlatformAdmin"],
  ["marketplaceSellerWorkspace", "authorizeAuthenticatedSession"],
  ["marketplaceSellerOnboarding", "authorizeAuthenticatedSession"],
  ["marketplaceProducts", "authorizeAuthenticatedSession"],
  ["marketplaceMedia", "authorizeAuthenticatedSession"],
  ["marketplaceShipping", "authorizeAuthenticatedSession"],
  ["marketplacePayouts", "authorizeAuthenticatedSession"],
  ["marketplaceSellerApplications", "authorizeAuthenticatedSession"],
  ["fraudReviewRoute", "authorizePlatformAdmin"],
  ["fraudReviewRoute", "validateSecureAuditEvent"],
  ["fraudReviewRoute", "resolve_fraud_assessment"],
  ["fraudReviewMigration", "fraud_review_aal2_required"],
  ["fraudReviewMigration", "secure_core_audit_events"],
  ["sentinelRoute", "<MfaGate>"],
  ["sentinelRoute", 'db.rpc("sentinel_admin_overview")'],
  ["sentinelSchema", "create schema if not exists sentinel_private"],
  ["sentinelSchema", "revoke all on schema sentinel_private from public, anon, authenticated"],
  ["sentinelSchema", "alter table sentinel_private.findings enable row level security"],
  ["sentinelSchema", "public.claim_platform_admin()"],
  ["sentinelDeny", "using (false) with check (false)"],
  ["tenantGuard", "new.tenant_id is distinct from old.tenant_id"],
  ["tenantGuard", "new.user_id is distinct from old.user_id"],
  ["triggerCleanup", "drop trigger if exists prevent_tenant_member_identity_change on public.tenant_members"],
  ["rustCore", "fn authorize(input: AuthorizationInput) -> Decision"],
  ["rustCore", "tenant_mismatch"],
  ["rustCore", "aal2_required"],
  ["rustCore", "fn check_idempotency(input: IdempotencyInput)"],
  ["rustCore", "idempotency_conflict"],
  ["rustCore", "fn validate_audit(input: AuditInput)"],
  ["rustCore", "#[cfg(test)]"],
];

const missing = requirements.filter(([key, fragment]) => !source[key].toLowerCase().includes(fragment.toLowerCase()));
if (missing.length) {
  console.error("ElooGo Secure Core contract check failed:");
  for (const [key, fragment] of missing) console.error(` - ${key}: missing ${fragment}`);
  process.exit(1);
}

console.log(`ElooGo Secure Core contract checks passed (${requirements.length} controls).`);
console.log("This static check does not replace database integration tests, a penetration test, or a production build.");
