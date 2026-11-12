interface Env {}
export const onRequestPost: PagesFunction<Env> = async ({ request }) => {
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
  const at = typeof payload.at === "string" ? payload.at.slice(0, 40) : new Date().toISOString();
  console.error("[ELOOGO_CLIENT_ROOT_ERROR]", JSON.stringify({
    type: "tanstack_root_error", message, stack, route, build, at,
    userAgent: (request.headers.get("user-agent") || "").slice(0, 300),
  }));
  return new Response(null, { status: 204 });
};