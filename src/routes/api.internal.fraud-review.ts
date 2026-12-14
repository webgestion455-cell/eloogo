import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authorizePlatformAdmin } from "@/lib/server/authorization";
import { recordSecureAuditEvent } from "@/lib/server/security-audit";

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
  return { db, actorId };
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
          const { db, actorId } = await requirePlatformAdmin(request);
          const body = reviewSchema.parse(await request.json());
          const { data, error } = await db
            .from("fraud_assessments")
            .update({
              decision: body.decision,
              reviewed_by: actorId,
              reviewed_at: new Date().toISOString(),
              review_reason: body.reason,
              updated_at: new Date().toISOString(),
            })
            .eq("id", body.assessmentId)
            .eq("decision", "review_required")
            .select("id,decision,risk_score")
            .maybeSingle();
          if (error) throw new Error("FRAUD_REVIEW_UPDATE_FAILED");
          if (!data) return Response.json({ error: "FRAUD_ASSESSMENT_ALREADY_RESOLVED" }, { status: 409 });
          await recordSecureAuditEvent({
            actor_id: actorId,
            action: "fraud.assessment.reviewed",
            target_type: "fraud_assessment",
            target_id: body.assessmentId,
            outcome: "success",
            policy_code: body.decision,
          });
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
