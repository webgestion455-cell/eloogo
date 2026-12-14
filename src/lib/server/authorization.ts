import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluateSecureAuthorization } from "./secure-core";
import { recordSecureAuditEvent } from "./security-audit";

type JwtClaims = {
  sub?: string;
  session_id?: string;
  aal?: string;
  amr?: { method?: string }[];
  amr_methods?: string[];
};

function verifiedClaims(token: string): JwtClaims | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4))) as JwtClaims;
  } catch {
    return null;
  }
}

function assuranceLevel(claims: JwtClaims): number {
  // AAL is authoritative; an AMR entry alone must never upgrade a session.
  return claims.aal === "aal2" ? 2 : claims.aal === "aal1" ? 1 : 0;
}

/** Call only after Supabase Auth has verified this bearer token with getClaims/getUser. */
export async function authorizeTenantPermission(
  db: SupabaseClient | any,
  token: string,
  userId: string,
  tenantId: string,
  permission: string,
): Promise<boolean> {
  const claims = verifiedClaims(token);
  if (!claims || claims.sub !== userId) return false;

  const sessionId = typeof claims.session_id === "string" ? claims.session_id : null;
  const { data, error } = await db.rpc("authorize_tenant_permission_for_user", {
    p_user_id: userId,
    p_tenant_id: tenantId,
    p_permission: permission,
    p_session_id: sessionId,
  });

  // The database RPC remains authoritative for live membership and permission
  // state. Rust independently applies the fail-closed policy to that result.
  if (error || data !== true) {
    try {
      await recordSecureAuditEvent({ actor_id: userId, tenant_id: tenantId, action: "authorization.tenant.denied", target_type: "tenant_permission", target_id: permission, outcome: "denied", policy_code: error ? "tenant_permission_lookup_failed" : "tenant_permission_not_granted" });
    } catch (auditError) { console.error("[Secure Core] tenant denial audit failed", auditError); }
    return false;
  }
  const decision = evaluateSecureAuthorization({
    actor_id: userId,
    actor_tenant_id: tenantId,
    resource_tenant_id: tenantId,
    membership_active: true,
    granted_permissions: [permission],
    required_permission: permission,
    aal: assuranceLevel(claims),
    require_aal2: false,
  });
  if (!decision.allow) {
    try {
      await recordSecureAuditEvent({ actor_id: userId, tenant_id: tenantId, action: "authorization.tenant.denied", target_type: "tenant_permission", target_id: permission, outcome: "denied", policy_code: decision.code });
    } catch (auditError) { console.error("[Secure Core] tenant denial audit failed", auditError); }
  }
  return decision.allow;
}

/** Platform admins require AAL2; support staff require a currently active staff record. */
export async function authorizePlatformSupport(
  db: SupabaseClient | any,
  userId: string,
  token: string,
): Promise<boolean> {
  const claims = verifiedClaims(token);
  if (!claims || claims.sub !== userId) return false;

  const [{ data: roles, error: rolesError }, { data: staff, error: staffError }] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", userId).in("role", ["admin", "support"]).limit(2),
    db.from("platform_staff").select("department,departments,permissions,active").eq("user_id", userId).eq("active", true).maybeSingle(),
  ]);
  if (rolesError || staffError) return false;

  const hasAdmin = (roles ?? []).some((role: { role: string }) => role.role === "admin");
  const staffSupport = Boolean(staff?.active && (
    staff.department === "support" ||
    staff.department === "product" ||
    staff.departments?.includes("support") ||
    staff.departments?.includes("product") ||
    staff.permissions?.includes("support.manage")
  ));
  const hasAccess = hasAdmin || staffSupport;

  const decision = evaluateSecureAuthorization({
    actor_id: userId,
    actor_tenant_id: "platform",
    resource_tenant_id: "platform",
    membership_active: hasAccess,
    granted_permissions: hasAccess ? ["platform.support"] : [],
    required_permission: "platform.support",
    aal: assuranceLevel(claims),
    require_aal2: hasAdmin,
  });
  if (!decision.allow) {
    try {
      await recordSecureAuditEvent({ actor_id: userId, action: "authorization.platform_support.denied", target_type: "platform_permission", target_id: "platform.support", outcome: "denied", policy_code: decision.code });
    } catch (auditError) { console.error("[Secure Core] platform denial audit failed", auditError); }
  }
  return decision.allow;
}
