import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

/** Resolve only a timezone explicitly associated with the recipient's account/profile.
 * Never infer a timezone from IP, phone prefix, tenant location, or email domain.
 */
export async function resolveRecipientTimeZone(userId?: string | null): Promise<string> {
  if (!userId) return "UTC";
  try {
    const [{ data: authResult }, { data: profile }] = await Promise.all([
      db.auth.admin.getUserById(userId),
      db.from("profiles").select("*").eq("id", userId).maybeSingle(),
    ]);
    const authUser = authResult?.user;
    const metadata = {
      ...((authUser?.app_metadata || {}) as Record<string, unknown>),
      ...((authUser?.user_metadata || {}) as Record<string, unknown>),
    };
    const profileFields = (profile || {}) as Record<string, unknown>;
    const candidate = [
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
