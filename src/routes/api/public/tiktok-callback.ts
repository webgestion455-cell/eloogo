import { createFileRoute } from "@tanstack/react-router";

const COOKIE = "eloogo_tiktok_oauth_state";
const REDIRECT_URI = "https://eloogo.app/api/public/tiktok-callback";
const clearCookie = `${COOKIE}=; Path=/api/public/tiktok-callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

function fail(message: string, status = 400) {
  const destination = new URL("https://eloogo.app/auth");
  destination.searchParams.set("tiktok_error", message);
  return new Response(null, { status: 302, headers: {
    Location: destination.toString(),
    "Set-Cookie": clearCookie,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  }});
}

export const Route = createFileRoute("/api/public/tiktok-callback")({
  server: { handlers: { GET: async ({ request }) => {
    const url = new URL(request.url);
    const code = url.searchParams.get("code") || "";
    const state = url.searchParams.get("state") || "";
    const cookie = request.headers.get("Cookie") || "";
    const savedState = cookie.split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1) || "";

    if (!state || !savedState || state.length !== savedState.length) return fail("state");
    let stateDiff = 0;
    for (let i = 0; i < state.length; i++) stateDiff |= state.charCodeAt(i) ^ savedState.charCodeAt(i);
    if (stateDiff !== 0) return fail("state");
    if (url.searchParams.has("error") || !code) return fail("denied");

    const clientKey = process.env["TIKTOK_CLIENT_KEY"] || "";
    const clientSecret = process.env["TIKTOK_CLIENT_SECRET"] || "";
    if (!clientKey || !clientSecret) return fail("config", 503);

    try {
      const tokenResponse = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-store" },
        body: new URLSearchParams({
          client_key: clientKey,
          client_secret: clientSecret,
          code,
          grant_type: "authorization_code",
          redirect_uri: REDIRECT_URI,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const tokenPayload = await tokenResponse.json() as { open_id?: string; access_token?: string; error?: string; error_description?: string; log_id?: string };
      const openId = tokenPayload.open_id;
      const accessToken = tokenPayload.access_token;
      if (!tokenResponse.ok || !openId || !accessToken) {
        console.error("TikTok OAuth token exchange failed", { status: tokenResponse.status, code: tokenPayload.error || "unknown" });
        return fail("exchange");
      }

      const profileResponse = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url", {
        headers: { Authorization: `Bearer ${accessToken}`, "Cache-Control": "no-store" },
        signal: AbortSignal.timeout(10000),
      });
      const profilePayload = await profileResponse.json() as { data?: { user?: { open_id?: string; display_name?: string; avatar_url?: string } }; error?: { code?: string } };
      const profile = profilePayload.data?.user;
      if (!profileResponse.ok || !profile || profile.open_id !== openId) {
        console.error("TikTok profile lookup failed", { status: profileResponse.status, code: profilePayload.error?.code || "unknown" });
        return fail("profile");
      }

      // Stable pseudonymous email lets Supabase Auth identify the same TikTok account on later logins.
      const identitySecret = process.env["SUPABASE_SERVICE_ROLE_KEY"] || "";
      if (!identitySecret) return fail("config", 503);
      const aliasKey = await crypto.subtle.importKey(
        "raw", new TextEncoder().encode(identitySecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
      );
      const digest = await crypto.subtle.sign("HMAC", aliasKey, new TextEncoder().encode("eloogo:tiktok:" + openId));
      const alias = "tt-" + [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("") + "@login.eloogo.invalid";

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // Supabase Auth enforces a 72-character password limit; 32 random bytes produce 64 hex characters.
      const password = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
      const { error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: alias,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: (profile.display_name || "Utilisateur TikTok").slice(0, 100),
          avatar_url: profile.avatar_url || null,
          auth_provider: "tiktok",
          tiktok_open_id: openId,
        },
      });
      if (createError && !/already|registered|exists/i.test(createError.message)) {
        console.error("TikTok Supabase user creation failed", createError.message);
        return fail("account");
      }

      const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email: alias });
      const tokenHash = link?.properties?.hashed_token;
      if (linkError || !tokenHash) {
        console.error("TikTok Supabase session link generation failed", linkError?.message || "missing token");
        return fail("session", 503);
      }
      const destination = new URL("https://eloogo.app/auth");
      destination.searchParams.set("tiktok_token", tokenHash);
      return new Response(null, { status: 302, headers: {
        Location: destination.toString(),
        "Set-Cookie": clearCookie,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      }});
    } catch (error) {
      console.error("TikTok OAuth callback failed", error instanceof Error ? error.name : "unknown");
      return fail("temporary", 503);
    }
  }}},
});
