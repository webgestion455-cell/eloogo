import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluateSecureAuthorization } from "./secure-core";
type JwtClaims = { sub?: string; session_id?: string; aal?: string; amr?: { method?: string }[]; amr_methods?: string[] };
function verifiedClaims(token: string): JwtClaims | null {
  try { const payload=token.split(".")[1]; if(!payload)return null; const normalized=payload.replace(/-/g,"+").replace(/_/g,"/"); return JSON.parse(atob(normalized+"=".repeat((4-normalized.length%4)%4))) as JwtClaims; } catch { return null; }
}
/** Call only after Supabase Auth has verified this bearer token with getUser(). */
export async function authorizeTenantPermission(db: SupabaseClient | any, token: string, userId: string, tenantId: string, permission: string): Promise<boolean> {
  const claims=verifiedClaims(token); if(!claims||claims.sub!==userId)return false;
  const sessionId=typeof claims.session_id==="string"?claims.session_id:null;
  const {data,error}=await db.rpc("authorize_tenant_permission_for_user",{p_user_id:userId,p_tenant_id:tenantId,p_permission:permission,p_session_id:sessionId});
  if (error || data !== true) return false;
  const decision = evaluateSecureAuthorization({
    actor_id: userId,
    actor_tenant_id: tenantId,
    resource_tenant_id: tenantId,
    membership_active: true,
    granted_permissions: [permission],
    required_permission: permission,
    aal: claims.aal === "aal2" || claims.amr?.some((method) => method.method === "totp") === true || claims.amr_methods?.includes("totp") === true ? 2 : 1,
    require_aal2: false,
  });
  return decision.allow;
}
/** Platform admins must present AAL2; support-only staff retain their support access. */
export async function authorizePlatformSupport(db: SupabaseClient | any,userId:string,token:string):Promise<boolean>{
  const claims=verifiedClaims(token); if(!claims||claims.sub!==userId)return false;
  const [{data:roles,error:rolesError},{data:staff,error:staffError}]=await Promise.all([
    db.from("user_roles").select("role").eq("user_id",userId).in("role",["admin","support"]).limit(2),
    db.from("platform_staff").select("department,departments,permissions,active").eq("user_id",userId).eq("active",true).maybeSingle(),
  ]);
  if(rolesError||staffError)return false;
  const hasAdmin=(roles??[]).some((r:{role:string})=>r.role==="admin");
  const hasAccess = hasAdmin || staffSupport;
  const decision = evaluateSecureAuthorization({
    actor_id: userId,
    actor_tenant_id: "platform",
    resource_tenant_id: "platform",
    membership_active: hasAccess,
    granted_permissions: hasAccess ? ["platform.support"] : [],
    required_permission: "platform.support",
    aal: claims.aal === "aal2" || claims.amr?.some((method) => method.method === "totp") === true || claims.amr_methods?.includes("totp") === true ? 2 : 1,
    require_aal2: hasAdmin,
  });
  return decision.allow;
  // Never trust a lingering user_roles.support row after staff deactivation.
  // Non-admin platform access must be backed by a currently active staff record.
  const staffSupport=Boolean(staff?.active && (
    staff.department==="support" || staff.department==="product" ||
    staff.departments?.includes("support") || staff.departments?.includes("product") ||
    staff.permissions?.includes("support.manage")
  ));
}
