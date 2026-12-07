import { createFileRoute } from "@tanstack/react-router";

const CALLBACK_URL = "https://eloogo.app/api/social";
const COOKIE = "eloogo_instagram_auth_state";
const META_VERSION = "v26.0";

export const Route = createFileRoute("/api/public/instagram-auth")({
  server: { handlers: { GET: async () => {
    const appId = process.env["META_SOCIAL_APP_ID"] || "";
    const configId = process.env["META_INSTAGRAM_UNIFIED_CONFIG_ID"] || "";
    if (!appId || !configId) {
      return Response.json({ error: "Instagram Login is not configured" }, {
        status: 503, headers: { "Cache-Control": "no-store" },
      });
    }
    const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const target = new URL("https://www.facebook.com/" + META_VERSION + "/dialog/oauth");
    target.search = new URLSearchParams({
      client_id: appId,
      redirect_uri: CALLBACK_URL,
      state,
      response_type: "code",
      config_id: configId,
      override_default_response_type: "true",
    }).toString();
    return new Response(null, { status: 302, headers: {
      Location: target.toString(),
      "Set-Cookie": COOKIE + "=" + state + "; Path=/api/social; HttpOnly; Secure; SameSite=Lax; Max-Age=600",
      "Cache-Control": "no-store",
    }});
  }}},
});
