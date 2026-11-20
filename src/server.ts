import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { handleResendInboundRequest } from "./lib/server/resend-inbound-handler";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

function applySecurityHeaders(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Permitted-Cross-Domain-Policies", "none");
  headers.set("X-DNS-Prefetch-Control", "off");
  headers.set("Permissions-Policy", "geolocation=(self), camera=(self), microphone=(self), payment=(self)");
  // Defense-in-depth CSP. HTTPS is allowed for resource categories that support
  // tenant-configured media/payment integrations; object embeds remain disabled.
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; " +
      "script-src 'self' 'sha256-5DNxPmaiYqXqu2egtsS8hJxfxtcl9KwuhtIH2XYmVEA=' https://static.cloudflareinsights.com; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' data: https://fonts.gstatic.com; " +
      "img-src 'self' data: blob: https:; " +
      "connect-src 'self' https: wss:; frame-src 'self' https:; form-action 'self' https:; " +
      "upgrade-insecure-requests",
  );
  // HSTS is centrally managed by the Cloudflare zone security_header setting.
  // This avoids conflicting origin/edge headers and keeps the policy consistent
  // across dynamic pages, static assets, redirects, and error responses.

  // SSR HTML can contain account-specific or tenant-specific data. Never allow
  // shared browser/proxy caches to retain it; immutable build assets are served
  // separately by Cloudflare and keep their normal asset caching policy.
  if ((headers.get("content-type") ?? "").toLowerCase().includes("text/html")) {
    headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
    headers.set("Pragma", "no-cache");
    headers.set("Expires", "0");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// h3 can turn an unhandled SSR exception into a normal JSON 500 response.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;
  const body = await response.clone().text();
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    if (payload.unhandled !== true || payload.message !== "HTTPError") return response;
  } catch {
    return response;
  }
  console.error(consumeLastCapturedError() ?? new Error("h3 swallowed SSR error"));
  return new Response(renderErrorPage(), { status: 500, headers: { "content-type": "text/html; charset=utf-8" } });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    let response: Response;
    try {
      const handler = await getServerEntry();
      response = await handler.fetch(request, env, ctx);
      response = await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      response = new Response(renderErrorPage(), { status: 500, headers: { "content-type": "text/html; charset=utf-8" } });
    }
    return applySecurityHeaders(request, response);
  },
  async email(message: { from: string; to: string; raw: ReadableStream<Uint8Array> }) {
    // Cloudflare Email Routing invokes this handler for customer reply aliases.
    // Reuse the hardened MIME parser and tenant authorization checks used by the
    // legacy inbound endpoint; no public HTTP webhook is required for this path.
    const secret = process.env.RESEND_WEBHOOK_SECRET || "";
    if (!secret) throw new Error("Inbound email secret is not configured");
    const response = await handleResendInboundRequest(new Request("https://eloogo.internal/api/webhooks/resend-inbound", {
      method: "POST",
      headers: {
        "content-type": "message/rfc822",
        "x-eloogo-inbound-secret": secret,
        "x-eloogo-envelope-to": message.to,
        "x-eloogo-envelope-from": message.from,
      },
      body: message.raw,
    }));
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error("Cloudflare inbound email processing failed (" + response.status + "): " + detail);
    }
  },
  async scheduled(_controller: { cron: string; scheduledTime: number }, _env: unknown, ctx: { waitUntil: (promise: Promise<unknown>) => void }) {
    ctx.waitUntil((async () => {
      try {
        const { runSchoolDailyMaintenance } = await import("./lib/school-cron");
        await runSchoolDailyMaintenance();
      } catch (error) {
        console.error("[school-cron] scheduled task failed", error);
      }
    })());
  },
};
