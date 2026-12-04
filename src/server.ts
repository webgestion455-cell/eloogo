import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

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
  // TanStack Start's request middleware sets a per-response nonce policy.
  // Keep this static policy only as a fallback for responses outside Start.
  if (!headers.has("Content-Security-Policy")) {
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
  }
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


async function handleClientErrorReport(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return new Response(null, { status: 415, headers: { "Cache-Control": "no-store" } });
  }
  const raw = await request.text();
  if (raw.length > 16_384) {
    return new Response(null, { status: 413, headers: { "Cache-Control": "no-store" } });
  }
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return new Response(null, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const value = input as Record<string, unknown>;
  const report = {
    type: typeof value.type === "string" ? value.type.slice(0, 80) : "client_error",
    message: typeof value.message === "string" ? value.message.slice(0, 2_000) : "Unknown browser error",
    stack: typeof value.stack === "string" ? value.stack.slice(0, 8_000) : undefined,
    route: typeof value.route === "string" ? value.route.slice(0, 300) : "/",
    filename: typeof value.filename === "string" ? value.filename.slice(0, 500) : undefined,
    blockedUri: typeof value.blockedUri === "string" ? value.blockedUri.slice(0, 500) : undefined,
    directive: typeof value.directive === "string" ? value.directive.slice(0, 120) : undefined,
    line: typeof value.line === "number" ? value.line : undefined,
    column: typeof value.column === "number" ? value.column : undefined,
    at: typeof value.at === "string" ? value.at.slice(0, 50) : undefined,
  };
  console.error("[ElooGo browser runtime]", JSON.stringify(report));
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/api/client-errors") {
      if (request.method !== "POST") {
        return applySecurityHeaders(request, new Response(null, { status: 405, headers: { Allow: "POST" } }));
      }
      try {
        return applySecurityHeaders(request, await handleClientErrorReport(request));
      } catch (error) {
        console.error("[ElooGo browser error intake failed]", error);
        return applySecurityHeaders(request, new Response(null, { status: 500 }));
      }
    }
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
