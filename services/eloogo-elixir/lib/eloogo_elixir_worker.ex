defmodule ElooGoElixirWorker do
  use Beamflare.Worker
  alias Beamflare.{JSON, Request, Response}

  @allowed_task_types [
    "marketplace.checkout",
    "marketplace.payment.retry",
    "delivery.quote.refresh",
    "notification.dispatch"
  ]
  @max_body_bytes 8_192

  @impl Beamflare.Worker
  def fetch(request, context) do
    case {request.method, request.path} do
      {"GET", "/health"} ->
        {:ok, Response.json(%{"ok" => true, "runtime" => "elixir-atomvm"}), context}
      {"POST", "/v1/events/prepare"} ->
        prepare_event(request, context)
      _ ->
        {:ok, Response.json(%{"error" => "not_found"}, status: 404), context}
    end
  end

  defp prepare_event(request, context) do
    with {:ok, body} <- Request.text_body(request),
         true <- byte_size(body) <= @max_body_bytes,
         {:ok, input} <- JSON.decode(body),
         {:ok, event} <- normalize_event(input) do
      {:ok, Response.json(%{
        "accepted" => true,
        "event_key" => event["idempotency_key"],
        "event_type" => event["task_type"],
        "actor_scope" => event["actor_scope"],
        "payload_digest" => event["payload_digest"]
      }), context}
    else
      false ->
        {:ok, Response.json(%{"error" => "payload_too_large"}, status: 413), context}
      {:error, reason} ->
        {:ok, Response.json(%{"error" => "invalid_event", "reason" => to_string(reason)}, status: 400), context}
    end
  end

  defp normalize_event(input) when is_map(input) do
    with {:ok, task_type} <- required_string(input, "task_type", 80),
         true <- task_type in @allowed_task_types,
         {:ok, actor_scope} <- required_string(input, "actor_scope", 160),
         {:ok, idempotency_key} <- required_string(input, "idempotency_key", 200),
         {:ok, payload_digest} <- required_string(input, "payload_digest", 64),
         true <- valid_digest?(payload_digest) do
      {:ok, %{
        "task_type" => task_type,
        "actor_scope" => actor_scope,
        "idempotency_key" => idempotency_key,
        "payload_digest" => payload_digest
      }}
    else
      false -> {:error, "unsupported_task_or_invalid_digest"}
      {:error, reason} -> {:error, reason}
    end
  end

  defp normalize_event(_), do: {:error, "event_must_be_an_object"}

  defp required_string(input, key, max_bytes) do
    case Map.get(input, key) do
      value when is_binary(value) and byte_size(value) > 0 and byte_size(value) <= max_bytes ->
        {:ok, value}
      _ ->
        {:error, "invalid_" <> key}
    end
  end

  defp valid_digest?(value) when is_binary(value) do
    byte_size(value) == 64 and lowercase_hex?(value)
  end

  defp valid_digest?(_), do: false

  defp lowercase_hex?(<<>>), do: true
  defp lowercase_hex?(<<char, rest::binary>>)
       when char in ?0..?9 or char in ?a..?f do
    lowercase_hex?(rest)
  end
  defp lowercase_hex?(_), do: false
end
