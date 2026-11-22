import { definePlugin } from "nitro";
import { runSchoolDailyMaintenance } from "../lib/school-cron";
import { runSmartDeliveryMaintenance } from "../lib/server/smart-delivery-engine";
import { sendEmail, type EmailInput } from "../lib/email-gateway.server";
import { supabaseAdmin } from "../integrations/supabase/client.server";

async function runEmailOutboxMaintenance() {
  const { data: jobs, error } = await (supabaseAdmin as any).rpc("claim_email_outbox", { p_limit: 20 });
  if (error) throw error;
  for (const job of jobs || []) {
    const result = await sendEmail({ ...(job.payload as EmailInput), disableQueue: true });
    const permanent = !result.ok && result.status !== undefined && result.status >= 400 && result.status < 500 &&
      ![401, 408, 425, 429].includes(result.status);
    const exhausted = Number(job.attempts || 0) >= 8;
    const status = result.ok ? "sent" : permanent || exhausted ? "failed" : "pending";
    const delaySeconds = Math.min(3600, 30 * (2 ** Math.max(0, Number(job.attempts || 1) - 1)));
    const { error: updateError } = await (supabaseAdmin as any).from("email_outbox")
      .update({
        status,
        payload: status === "sent" || status === "failed" ? {} : job.payload,
        provider: result.ok ? result.provider || null : null,
        provider_message_id: result.ok ? result.id : null,
        last_http_status: result.ok ? null : result.status ?? null,
        last_error: result.ok ? null : result.error.slice(0, 500),
        run_after: new Date(Date.now() + delaySeconds * 1000).toISOString(),
        locked_at: null,
        lock_token: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id)
      .eq("lock_token", job.lock_token);
    if (updateError) {
      console.error("[email-outbox] job status update failed", { jobId: job.id, error: updateError.message });
      continue;
    }
    if (status === "sent" || status === "failed") {
      const patch = {
        delivery_status: status,
        delivery_error: result.ok ? null : result.error.slice(0, 500),
        ...(status === "sent" ? { provider_message_id: result.id } : {}),
      };
      const updates = await Promise.all([
        supabaseAdmin.from("tenant_customer_email_messages").update(patch).eq("provider_message_id", job.id),
        supabaseAdmin.from("platform_customer_email_messages").update(patch).eq("provider_message_id", job.id),
        supabaseAdmin.from("contact_message_replies").update(patch).eq("provider_message_id", job.id).not("author_id", "is", null),
      ]);
      const failedUpdate = updates.find(item => item.error);
      if (failedUpdate?.error) console.error("[email-outbox] message state sync failed", { jobId: job.id, error: failedUpdate.error.message });
    }
  }
  await (supabaseAdmin as any).from("email_outbox").delete().in("status", ["sent", "failed"]).lt("updated_at", new Date(Date.now() - 30 * 86400_000).toISOString());
  return { processed: (jobs || []).length };
}



/**
 * Nitro's Cloudflare module runtime dispatches Cron Triggers through this hook.
 * The scheduled export in the TanStack server entry is not the Worker event
 * handler, so register the maintenance work with Nitro explicitly.
 */
export default definePlugin((nitroApp) => {
  nitroApp.hooks.hook("cloudflare:scheduled", async () => {
    // Run delivery first: it must not be delayed by unrelated school/email work.
    try {
      const result = await runSmartDeliveryMaintenance();
      console.info("[smart-delivery] scheduled maintenance completed", result);
    } catch (error) {
      console.error("[smart-delivery] scheduled maintenance failed", error);
    }

    try {
      const result = await runEmailOutboxMaintenance();
      console.info("[email-outbox] scheduled retry completed", result);
    } catch (error) {
      console.error("[email-outbox] scheduled retry failed", error);
    }

    try {
      const result = await runSchoolDailyMaintenance();
      console.info("[school-cron] scheduled school maintenance completed", result);
    } catch (error) {
      console.error("[school-cron] scheduled task failed", error);
    }
  });
});
