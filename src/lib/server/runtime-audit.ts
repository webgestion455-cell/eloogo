import { supabaseAdmin } from "../../integrations/supabase/client.server.ts";

type RuntimeEventInput = {
  tenantId?: string | null;
  actorId?: string | null;
  category: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  outcome?: "success" | "denied" | "failure";
  requestId?: string | null;
  method?: string | null;
  route?: string | null;
  statusCode?: number | null;
  durationMs?: number | null;
  details?: Record<string, unknown>;
};

const SENSITIVE_KEY = /password|secret|token|otp|authorization|cookie|email|phone|address|api.?key|credential|private.?key|refresh|session|payment.?method|card|cvv|birth|passport|identity|signature/i;
const SECRET_VALUE = /(Bearer\s+)[A-Za-z0-9._~+\/-]+=*/gi;
const EMAIL_VALUE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function sanitize(value: unknown, key = "", depth = 0): unknown {
  if (SENSITIVE_KEY.test(key)) return "[redacted]";
  if (depth > 5) return "[depth_limited]";
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => sanitize(item, "", depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).slice(0, 40)
      .map(([childKey, childValue]) => [childKey, sanitize(childValue, childKey, depth + 1)]));
  }
  if (typeof value === "string") {
    return value.slice(0, 2000).replace(SECRET_VALUE, "$1[redacted]").replace(EMAIL_VALUE, "[email]");
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  return undefined;
}

export async function recordRuntimeEvent(input: RuntimeEventInput): Promise<void> {
  const db = supabaseAdmin as any;
  const details = sanitize(input.details ?? {}) as Record<string, unknown>;
  const { error } = await db.from("platform_runtime_events").insert({
    tenant_id: input.tenantId ?? null,
    actor_id: input.actorId ?? null,
    category: input.category.slice(0, 48),
    action: input.action.slice(0, 100),
    target_type: input.targetType?.slice(0, 80) ?? null,
    target_id: input.targetId?.slice(0, 160) ?? null,
    outcome: input.outcome ?? "success",
    request_id: input.requestId?.slice(0, 120) ?? null,
    http_method: input.method?.slice(0, 12) ?? null,
    route: input.route?.slice(0, 300) ?? null,
    status_code: input.statusCode ?? null,
    duration_ms: input.durationMs ?? null,
    details,
  });
  if (error) throw new Error("RUNTIME_AUDIT_PERSISTENCE_FAILED");
}

/** Captures a server request without retaining query strings, bodies, cookies or IP addresses. */
export async function recordHttpRequestEvent(request: Request, response: Response, durationMs: number): Promise<void> {
  const url = new URL(request.url);
  const route = url.pathname;
  if (route === "/api/runtime-telemetry" || route === "/api/client-errors") return;
  if (/\.(?:js|css|map|png|jpe?g|webp|avif|svg|ico|woff2?|ttf|mp4|webm|pdf)$/i.test(route)) return;
  if (route.startsWith("/_") || route === "/favicon.ico" || route === "/robots.txt") return;

  let actorId: string | null = null;
  let tenantId: string | null = null;
  const authHeader = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1];
  const db = supabaseAdmin as any;
  if (token) {
    try {
      const { data, error } = await db.auth.getUser(token);
      if (!error && typeof data?.user?.id === "string") actorId = data.user.id;
    } catch { /* anonymous telemetry remains useful */ }
  }

  let bodyTenant: string | null = null;
  if (!request.method.match(/^(GET|HEAD)$/i) && (request.headers.get("content-type") ?? "").includes("application/json")) {
    try {
      const body = await request.clone().json() as Record<string, unknown>;
      if (typeof body?.tenantId === "string") bodyTenant = body.tenantId;
    } catch { /* request body is not relevant to telemetry */ }
  }
  const requestedTenant = request.headers.get("x-eloogo-tenant-id")
    ?? url.searchParams.get("tenantId")
    ?? url.searchParams.get("tenant_id")
    ?? bodyTenant;
  if (actorId && requestedTenant && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedTenant)) {
    const [{ data: member }, { data: owner }] = await Promise.all([
      db.from("tenant_members").select("id").eq("tenant_id", requestedTenant).eq("user_id", actorId).maybeSingle(),
      db.from("tenants").select("id").eq("id", requestedTenant).eq("created_by", actorId).maybeSingle(),
    ]);
    if (member || owner) tenantId = requestedTenant;
  }

  const status = response.status;
  const isApi = route.startsWith("/api/");
  const outcome = status >= 500 ? "failure" : status === 401 || status === 403 ? "denied" : status >= 400 ? "failure" : "success";
  await recordRuntimeEvent({
    tenantId, actorId,
    category: isApi ? "api" : "navigation",
    action: isApi ? "api.request" : "page.view",
    outcome,
    requestId: request.headers.get("cf-ray") ?? crypto.randomUUID(),
    method: request.method,
    route,
    statusCode: status,
    durationMs: Math.max(0, Math.round(durationMs)),
    details: { content_type: response.headers.get("content-type")?.slice(0, 80) ?? null },
  });
}
