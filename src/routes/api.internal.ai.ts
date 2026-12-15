import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authorizeAuthenticatedSession, authorizeTenantPermission } from "@/lib/server/authorization";
import { getRuntimeService } from "@/lib/server/runtime-bindings";

const requestSchema = z.object({
  tenantId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
  context: z.enum(["general", "dashboard", "marketplace", "live_chat"]).default("general"),
});

async function handle(request: Request) {
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405 });
  try {
    const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
    const body = requestSchema.parse(await request.json());
    const db = supabaseAdmin as any;
    const session = await authorizeAuthenticatedSession(db, token);
    if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });

    if (body.context !== "marketplace" && !body.tenantId) {
      return Response.json({ error: "tenant_required" }, { status: 400 });
    }
    if (body.tenantId) {
      const { data: tenant, error } = await db.from("tenants")
        .select("id,sector,status").eq("id", body.tenantId).maybeSingle();
      if (error || !tenant || tenant.status !== "active") {
        return Response.json({ error: "tenant_unavailable" }, { status: 404 });
      }
      const { data: membership, error: membershipError } = await db.from("tenant_members")
        .select("id").eq("tenant_id", body.tenantId).eq("user_id", session.userId).maybeSingle();
      if (membershipError || !membership) return Response.json({ error: "forbidden" }, { status: 403 });
      if (body.context === "dashboard") {
        const permission = tenant.sector === "school" ? "school.manage" : "dashboard.view";
        if (!(await authorizeTenantPermission(db, token, session.userId, body.tenantId, permission))) {
          return Response.json({ error: "forbidden" }, { status: 403 });
        }
      }
    }

    const engine = getRuntimeService("INTELLIGENCE_ENGINE");
    if (!engine) return Response.json({ error: "intelligence_engine_unavailable" }, { status: 503 });
    const response = await engine.fetch(new Request("https://intelligence.internal/v1/ai/intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: body.message, context: body.context }),
    }));
    if (!response.ok) return Response.json({ error: "intent_analysis_failed" }, { status: 503 });
    const intent = await response.json() as Record<string, unknown>;

    // Phase 1 classifies intent only: no private record retrieval, factual synthesis,
    // or external action is allowed until each tool has its own permission contract.
    return Response.json({
      assistant: "ElooGo Intelligence",
      status: intent.requires_model === true ? "model_not_configured" : "intent_ready",
      intent,
      message: intent.requires_model === true
        ? "La demande nécessite un modèle génératif. Aucun service payant ou modèle externe n'est appelé et aucune réponse factuelle n'est inventée."
        : "Demande comprise. Les outils métier seront raccordés avec leurs contrôles d'accès et leurs sources vérifiables.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof z.ZodError) return Response.json({ error: "invalid_request" }, { status: 400 });
    console.error("[ElooGo AI] request failed", error);
    return Response.json({ error: "assistant_unavailable" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/internal/ai")({
  server: { handlers: { POST: ({ request }) => handle(request) } },
});
