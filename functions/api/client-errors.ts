interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) return new Response(null, { status: 415 });

  let payload: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 16000) return new Response(null, { status: 413 });
    payload = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }

  const message = typeof payload.message === "string" ? payload.message.slice(0, 2000) : "Unknown client error";
  const stack = typeof payload.stack === "string" ? payload.stack.slice(0, 12000) : "";
  const route = typeof payload.route === "string" && payload.route.startsWith("/") ? payload.route.slice(0, 300) : "/";
  const build = typeof payload.build === "string" ? payload.build.slice(0, 80) : "unknown";
  const occurredAt = typeof payload.at === "string" ? payload.at.slice(0, 40) : new Date().toISOString();
  const userAgent = (request.headers.get("user-agent") || "").slice(0, 300);

  const record = {
    error_type: typeof payload.type === "string" ? payload.type.slice(0, 100) : "tanstack_root_error",
    message,
    stack,
    route,
    build,
    user_agent: userAgent,
    occurred_at: occurredAt,
  };

  console.error("[ELOOGO_CLIENT_ROOT_ERROR]", JSON.stringify(record));

  const supabaseUrl = env.SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[ELOOGO_CLIENT_ROOT_ERROR] Persistent storage is not configured");
    return new Response(null, { status: 503 });
  }

  try {
    const response = await fetch(new URL("/rest/v1/client_runtime_errors", supabaseUrl), {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
        "content-type": "application/json",
        prefer: "return=minimal",
      },
      body: JSON.stringify(record),
    });
    if (!response.ok) {
      console.error("[ELOOGO_CLIENT_ROOT_ERROR] Supabase insert failed", response.status);
      return new Response(null, { status: 502 });
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[ELOOGO_CLIENT_ROOT_ERROR] Persistence request failed", error);
    return new Response(null, { status: 502 });
  }
};
