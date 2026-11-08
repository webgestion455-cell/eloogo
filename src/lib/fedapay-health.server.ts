import { resolveFedaPayBase } from "./fedapay-environment";

export type FedaPayApiCheck = { authenticated: true; resource: "transactions"; sampleCount: number | null };

/** Verify the FedaPay key against the same documented read-only API resource used by checkout. No charge is created. */
export async function verifyFedaPayApiKey(secretKey: string, configuredMode?: string): Promise<FedaPayApiCheck> {
  const key = secretKey.trim();
  if (!key) throw new Error("fedapay_not_configured");
  const base = resolveFedaPayBase(configuredMode, key);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const keyFingerprint = Array.from(new Uint8Array(digest).slice(0, 6))
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const keyType = /^sk_live_/i.test(key) ? "live_secret"
    : /^sk_(sandbox|test)_/i.test(key) ? "sandbox_secret" : "unrecognized_secret_format";

  // FedaPay documents GET /v1/transactions and returns an empty list for a new account.
  // This probes the same API family used to create checkout sessions without charging anyone.
  const response = await fetch(`${base}/v1/transactions`, {
    method: "GET",
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const responseText = await response.text().catch(() => "");
    let providerCode = "";
    try {
      const body = JSON.parse(responseText) as Record<string, unknown>;
      const nestedError = body.error && typeof body.error === "object"
        ? body.error as Record<string, unknown> : null;
      const candidate = body.code ?? nestedError?.code ?? body.type ?? body.error;
      if (typeof candidate === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate)) providerCode = candidate;
    } catch {
      // Non-JSON responses are represented by the HTTP status only.
    }
    console.error("FedaPay API key check rejected", {
      httpStatus: response.status, apiHost: new URL(base).hostname, keyType,
      keyLength: key.length, keyFingerprint, providerCode: providerCode || undefined,
    });
    throw new Error(response.status === 401 || response.status === 403
      ? `fedapay_invalid_credentials_http_${response.status}_${keyType}_${keyFingerprint}`
      : `fedapay_api_unavailable_http_${response.status}_${providerCode || "unknown"}_${keyFingerprint}`);
  }
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("fedapay_invalid_api_response");
  const rows = payload.transactions ?? payload["v1/transactions"] ?? payload.data;
  if (payload.success !== true || !Array.isArray(rows)) throw new Error("fedapay_invalid_api_response");
  return { authenticated: true, resource: "transactions", sampleCount: rows.length };
}
