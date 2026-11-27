import { createFileRoute } from "@tanstack/react-router";

const COOKIE = "eloogo_tiktok_oauth_state";
const REDIRECT_URI = "https://eloogo.app/api/public/tiktok-callback";

export const Route = createFileRoute("/api/public/tiktok-auth")({
  server: { handlers: { GET: async () => {
    const clientKey = process.env["TIKTOK_CLIENT_KEY"] || "";
    const clientSecret = process.env["TIKTOK_CLIENT_SECRET"] || "";
    if (!clientKey || !clientSecret) {
      return Response.json({ error: "TikTok OAuth is not configured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
    const authorize = new URL("https://www.tiktok.com/v2/auth/authorize/");
    authorize.search = new URLSearchParams({
      client_key: clientKey,
      response_type: "code",
      scope: "user.info.basic",
      redirect_uri: REDIRECT_URI,
      state,
      // Reuse an existing TikTok browser session when available instead of forcing a fresh login.
      disable_auto_auth: "0",
    }).toString();

    return new Response(null, { status: 302, headers: {
      Location: authorize.toString(),
      "Set-Cookie": `${COOKIE}=${state}; Path=/api/public/tiktok-callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      "Cache-Control": "no-store",
    }});
  }}},
});
