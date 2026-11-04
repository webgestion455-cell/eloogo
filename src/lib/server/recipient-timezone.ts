import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

/** Resolve only a timezone explicitly associated with the recipient's account/profile.
 * Never infer a timezone from IP, phone prefix, tenant location, or email domain.
 */
export async function resolveRecipientTimeZone(userId?: string | null, email?: string | null, tenantId?: string | null): Promise<string> {
  try {
    let resolvedUserId = userId || null;
    let customer: Record<string, unknown> = {};
    if (email) {
      let customerQuery = db.from("customers").select("*").ilike("email", email.trim()).limit(1);
      if (tenantId) customerQuery = customerQuery.eq("tenant_id", tenantId);
      const { data } = await customerQuery.maybeSingle();
      customer = (data || {}) as Record<string, unknown>;
      if (!resolvedUserId && typeof customer.user_id === "string") resolvedUserId = customer.user_id;
    }
    const [{ data: authResult }, { data: profile }] = await Promise.all([
      resolvedUserId ? db.auth.admin.getUserById(resolvedUserId) : Promise.resolve({ data: null }),
      resolvedUserId ? db.from("profiles").select("*").eq("id", resolvedUserId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const authUser = authResult?.user;
    if (email && authUser?.email && authUser.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
      resolvedUserId = null;
    }
    const metadata = resolvedUserId ? {
      ...((authUser?.app_metadata || {}) as Record<string, unknown>),
      ...((authUser?.user_metadata || {}) as Record<string, unknown>),
    } : {};
    const profileFields = (resolvedUserId ? profile : null || {}) as Record<string, unknown>;
    const candidate = [
      customer.time_zone, customer.timezone, customer.iana_timezone,
      metadata.time_zone, metadata.timezone, metadata.iana_timezone,
      profileFields.time_zone, profileFields.timezone, profileFields.iana_timezone,
    ].find((value) => typeof value === "string" && value.trim()) as string | undefined;
    if (!candidate) return "UTC";
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(new Date());
      return candidate;
    } catch {
      return "UTC";
    }
  } catch {
    return "UTC";
  }
}
