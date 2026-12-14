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

async function verifiedClaims(db: SupabaseClient | any, token: string): Promise<JwtClaims | null> {
  try {
    const { data, error } = await db.auth.getClaims(token);
    if (error || !data?.claims || typeof data.claims.sub !== "string") return null;
    return data.claims as JwtClaims;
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
  const claims = await verifiedClaims(db, token);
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
  const claims = await verifiedClaims(db, token);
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


/** Verifies a bearer session with Supabase and applies the Rust session policy. */
export async function authorizeAuthenticatedSession(
  db: SupabaseClient | any,
  token: string,
  expectedUserId?: string,
): Promise<{ userId: string; aal: number } | null> {
  try {
    const [{ data: userData, error: userError }, claims] = await Promise.all([
      db.auth.getUser(token),
      verifiedClaims(db, token),
    ]);
    const userId = userData?.user?.id;
    if (userError || !userId || !claims || claims.sub !== userId || (expectedUserId && expectedUserId !== userId)) return null;
    const aal = assuranceLevel(claims);
    const decision = evaluateSecureAuthorization({
      actor_id: userId,
      actor_tenant_id: "platform",
      resource_tenant_id: "platform",
      membership_active: true,
      granted_permissions: ["auth.session"],
      required_permission: "auth.session",
      aal,
      require_aal2: false,
    });
    if (!decision.allow) {
      await recordSecureAuditEvent({
        actor_id: userId,
        action: "authorization.session.denied",
        target_type: "session",
        target_id: typeof claims.session_id === "string" ? claims.session_id : userId,
        outcome: "denied",
        policy_code: decision.code,
      }).catch((error) => console.error("[Secure Core] session denial audit failed", error));
      return null;
    }
    return { userId, aal };
  } catch {
    return null;
  }
}

/** Marketplace/platform administration requires an active staff record and AAL2. */
export async function authorizePlatformAdmin(
  db: SupabaseClient | any,
  token: string,
  expectedUserId?: string,
): Promise<string | null> {
  const session = await authorizeAuthenticatedSession(db, token, expectedUserId);
  if (!session) return null;
  const { data: role, error: roleError } = await db
    .from("user_roles").select("role").eq("user_id", session.userId).eq("role", "admin").maybeSingle();
  const { data: staff, error: staffError } = await db
    .from("platform_staff").select("active").eq("user_id", session.userId).maybeSingle();
  if (roleError || staffError) return null;
  const decision = evaluateSecureAuthorization({
    actor_id: session.userId,
    actor_tenant_id: "platform",
    resource_tenant_id: "platform",
    membership_active: Boolean(role && staff?.active),
    granted_permissions: role && staff?.active ? ["platform.admin"] : [],
    required_permission: "platform.admin",
    aal: session.aal,
    require_aal2: true,
  });
  if (!decision.allow) {
    await recordSecureAuditEvent({
      actor_id: session.userId,
      action: "authorization.platform_admin.denied",
      target_type: "platform_permission",
      target_id: "platform.admin",
      outcome: "denied",
      policy_code: decision.code,
    }).catch((error) => console.error("[Secure Core] admin denial audit failed", error));
    return null;
  }
  return session.userId;
}
