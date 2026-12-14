import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authorizePlatformAdmin } from "@/lib/server/authorization";
import { validateSecureAuditEvent } from "@/lib/server/secure-core";

const reviewSchema = z.object({
  assessmentId: z.string().uuid(),
  decision: z.enum(["approved", "blocked"]),
  reason: z.string().trim().min(8).max(1000),
});

async function requirePlatformAdmin(request: Request) {
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new Error("FRAUD_REVIEW_AUTH_REQUIRED");
  const db = supabaseAdmin as any;
  const actorId = await authorizePlatformAdmin(db, token);
  if (!actorId) throw new Error("FRAUD_REVIEW_FORBIDDEN");
  const { data: claimsData, error: claimsError } = await db.auth.getClaims(token);
  if (claimsError || claimsData?.claims?.aal !== "aal2") throw new Error("FRAUD_REVIEW_FORBIDDEN");
  return { db, actorId, aal: claimsData.claims.aal as string };
}

export const Route = createFileRoute("/api/internal/fraud-review")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { db } = await requirePlatformAdmin(request);
          const { data, error } = await db
            .from("fraud_assessments")
            .select("id,country_code,amount_minor,item_quantity,seller_count,orders_24h,risk_score,decision,reason_codes,model_version,created_at")
            .eq("decision", "review_required")
            .order("created_at", { ascending: false })
            .limit(100);
          if (error) throw new Error("FRAUD_REVIEW_QUEUE_FAILED");
          return Response.json({ assessments: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error instanceof Error ? error.message : "FRAUD_REVIEW_FAILED";
          const status = code.endsWith("AUTH_REQUIRED") ? 401 : code.endsWith("FORBIDDEN") ? 403 : 500;
          return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
        }
      },
      POST: async ({ request }) => {
        try {
          const { db, actorId, aal } = await requirePlatformAdmin(request);
          const body = reviewSchema.parse(await request.json());
          const occurredAt = Date.now();
          const event = {
            event_id: crypto.randomUUID(),
            actor_id: actorId,
            tenant_id: "platform",
            action: "fraud.assessment.reviewed",
            target_type: "fraud_assessment",
            target_id: body.assessmentId,
            occurred_at: occurredAt,
            outcome: "success" as const,
          };
          const validation = validateSecureAuditEvent(event);
          if (!validation.valid) throw new Error("FRAUD_REVIEW_AUDIT_INVALID");
          const { data, error } = await db.rpc("resolve_fraud_assessment", {
            p_assessment_id: body.assessmentId,
            p_actor_id: actorId,
            p_aal: aal,
            p_decision: body.decision,
            p_reason: body.reason,
            p_event_id: event.event_id,
            p_occurred_at: new Date(occurredAt).toISOString(),
            p_policy_code: body.decision,
          });
          if (error) {
            if (error.message?.includes("already_resolved")) {
              return Response.json({ error: "FRAUD_ASSESSMENT_ALREADY_RESOLVED" }, { status: 409 });
            }
            throw new Error("FRAUD_REVIEW_TRANSACTION_FAILED");
          }
          return Response.json({ assessment: data }, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error instanceof Error ? error.message : "FRAUD_REVIEW_FAILED";
          const status = code.endsWith("AUTH_REQUIRED") ? 401 : code.endsWith("FORBIDDEN") ? 403 : error instanceof z.ZodError ? 400 : 500;
          return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});
