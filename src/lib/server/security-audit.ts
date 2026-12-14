import { validateSecureAuditEvent } from "./secure-core";

type SecureAuditInput = {
  actor_id: string;
  tenant_id?: string;
  action: string;
  target_type: string;
  target_id: string;
  outcome: "success" | "denied" | "failure";
  policy_code: string;
};

/** Persist validated security decisions through the server-only service-role client. */
export async function recordSecureAuditEvent(input: SecureAuditInput): Promise<void> {
  const occurredAt = Date.now();
  const event = {
    event_id: crypto.randomUUID(),
    actor_id: input.actor_id,
    tenant_id: input.tenant_id ?? "platform",
    action: input.action,
    target_type: input.target_type,
    target_id: input.target_id,
    occurred_at: occurredAt,
    outcome: input.outcome,
  };
  const validation = validateSecureAuditEvent(event);
  if (!validation.valid) throw new Error("SECURE_AUDIT_EVENT_INVALID");

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { error } = await admin.from("secure_core_audit_events").insert({
    ...event,
    occurred_at: new Date(occurredAt).toISOString(),
    policy_code: input.policy_code,
  });
  if (error) throw new Error("SECURE_AUDIT_PERSISTENCE_FAILED");
}
