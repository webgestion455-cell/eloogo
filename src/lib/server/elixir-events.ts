import { getRuntimeService } from "./runtime-bindings";

export type ElixirEventType =
  | "marketplace.checkout"
  | "marketplace.payment.retry"
  | "delivery.quote.refresh"
  | "notification.dispatch";

/** Validate and normalize a distributed event envelope in the private Elixir edge worker. */
export async function prepareElixirEvent(input: {
  taskType: ElixirEventType;
  actorScope: string;
  idempotencyKey: string;
  payloadDigest: string;
}): Promise<{ eventKey: string }> {
  const service = getRuntimeService("ELIXIR_ENGINE");
  if (!service) throw new Error("ELIXIR_ENGINE_UNAVAILABLE");

  const response = await service.fetch(
    new Request("https://elixir.internal/v1/events/prepare", {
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
  if (!response.ok) throw new Error("ELIXIR_EVENT_REJECTED");

  const result = (await response.json()) as { accepted?: boolean; event_key?: string };
  if (
    result.accepted !== true ||
    typeof result.event_key !== "string" ||
    result.event_key !== input.idempotencyKey
  ) {
    throw new Error("ELIXIR_EVENT_RESPONSE_INVALID");
  }
  return { eventKey: result.event_key };
}
