import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const originSchema = z.string().url().refine((v) => { try { const u = new URL(v); return u.origin === v && (u.protocol === "https:" || u.hostname === "localhost" || u.hostname === "127.0.0.1"); } catch { return false; } });
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (b) => b.toString(16).padStart(2, "0")).join("");
function json(data: unknown, status = 200) { return Response.json(data, { status, headers: { "Cache-Control": "no-store" } }); }
async function authorize(request: Request, tenantId: string) {
  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!bearer) return null;
  const { data: result, error } = await db.auth.getUser(bearer);
  if (error || !result.user) return null;
  const { data: tenant, error: te } = await db.from("tenants").select("id,status,created_by,sector").eq("id", tenantId).maybeSingle();
  if (te || !tenant || tenant.status !== "active") return null;
  let permitted = tenant.created_by === result.user.id;
  if (!permitted) {
    const { data: member } = await db.from("tenant_members").select("user_id,role").eq("tenant_id", tenantId).eq("user_id", result.user.id).maybeSingle();
    if (member && (member.role === "owner" || member.role === "admin")) permitted = true;
    else if (member) {
      const { data: permissions } = await db.from("role_permissions").select("permission").eq("sector", tenant.sector).eq("role", member.role).eq("permission", "settings.manage").limit(1);
      permitted = Boolean(permissions?.length);
    }
  }
  if (!permitted) return null;
  return { user: result.user, tenant };
}
async function handler(request: Request) {
  if (request.method !== "POST" && request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const url = new URL(request.url);
  let body: any = {};
  if (request.method === "POST") { try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); } }
  const input = z.object({ tenantId: z.string().uuid() }).safeParse(request.method === "GET" ? { tenantId: url.searchParams.get("tenantId") } : body);
  if (!input.success) return json({ error: "tenant_id_required" }, 400);
  const auth = await authorize(request, input.data.tenantId);
  if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
  if (request.method === "GET" || body.action === "list") {
    const { data, error } = await db.from("tenant_public_api_keys").select("id,name,key_prefix,key_type,scopes,allowed_origins,created_at,last_used_at,revoked_at").eq("tenant_id", auth.tenant.id).order("created_at", { ascending: false }).limit(100);
    if (error) return json({ error: "keys_unavailable" }, 500);
    return json({ data: data ?? [] });
  }
  if (body.action === "create") {
    const parsed = z.object({ tenantId: z.string().uuid(), action: z.literal("create"), name: z.string().trim().min(2).max(80), allowedOrigins: z.array(originSchema).max(20).default([]) }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request", details: parsed.error.flatten() }, 400);
    const { count, error: countError } = await db.from("tenant_public_api_keys").select("id", { count: "exact", head: true }).eq("tenant_id", auth.tenant.id).is("revoked_at", null);
    if (countError) return json({ error: "keys_unavailable" }, 500);
    if ((count ?? 0) >= 10) return json({ error: "key_limit_reached", message: "Maximum 10 clés actives par entreprise." }, 409);
    const secret = "elg_pub_" + Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    const { data, error } = await db.from("tenant_public_api_keys").insert({
      tenant_id: auth.tenant.id, name: parsed.data.name, key_prefix: secret.slice(0, 16),
      key_hash: await hash(secret), key_type: "public", scopes: ["chat:read", "chat:write"],
      allowed_origins: parsed.data.allowedOrigins, created_by: auth.user.id,
    }).select("id,name,key_prefix,scopes,allowed_origins,created_at").single();
    if (error || !data) return json({ error: "key_creation_failed" }, 500);
    return json({ data: { ...data, key: secret, warning: "Cette clé ne sera plus affichée. Conservez-la dans un gestionnaire de secrets." } }, 201);
  }
  if (body.action === "revoke") {
    const parsed = z.object({ tenantId: z.string().uuid(), action: z.literal("revoke"), keyId: z.string().uuid() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const { data, error } = await db.from("tenant_public_api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", parsed.data.keyId).eq("tenant_id", auth.tenant.id).is("revoked_at", null).select("id").maybeSingle();
    if (error) return json({ error: "key_revocation_failed" }, 500);
    if (!data) return json({ error: "key_not_found" }, 404);
    return json({ data: { id: data.id, revoked: true } });
  }
  return json({ error: "unknown_action" }, 400);
}
export const Route = createFileRoute("/api/v1/keys")({ server: { handlers: {
  GET: async ({ request }) => handler(request),
  POST: async ({ request }) => handler(request),
} } });
