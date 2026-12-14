import { prepareElixirEvent } from "./elixir-events";
import { getRuntimeService } from "./runtime-bindings";

export type DistributedTaskType =
  | "marketplace.checkout"
  | "marketplace.payment.retry"
  | "delivery.quote.refresh"
  | "notification.dispatch";

/** Validate the event envelope in Elixir, then derive its deterministic job ID in Go. */
export async function prepareDistributedJob(input: {
  taskType: DistributedTaskType;
  actorScope: string;
  idempotencyKey: string;
  payloadDigest: string;
}): Promise<{ jobId: string }> {
  await prepareElixirEvent(input);

  const service = getRuntimeService("DISTRIBUTED_ENGINE");
  if (!service) throw new Error("DISTRIBUTED_ENGINE_UNAVAILABLE");

  const response = await service.fetch(
    new Request("https://distributed.internal/v1/jobs/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task_type: input.taskType,
        actor_scope: input.actorScope,
        idempotency_key: input.idempotencyKey,
        payload_digest: input.payloadDigest,
      }),
    }),
  );
  if (!response.ok) throw new Error("DISTRIBUTED_JOB_REJECTED");

  const result = (await response.json()) as { accepted?: boolean; job_id?: string };
  const jobId = result.job_id;
  if (result.accepted !== true || typeof jobId !== "string" || !/^[a-f0-9]{64}$/.test(jobId)) {
    throw new Error("DISTRIBUTED_JOB_RESPONSE_INVALID");
  }
  return { jobId };
}
