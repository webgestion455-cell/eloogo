import { resolveFedaPayBase } from "./fedapay-environment";

export type FedaPayApiCheck = { authenticated: true; resource: "transactions"; sampleCount: number | null };

/** Verify a FedaPay secret with a documented, read-only API endpoint. No charge is created. */
export async function verifyFedaPayApiKey(secretKey: string, configuredMode?: string): Promise<FedaPayApiCheck> {
  const key = secretKey.trim();
  if (!key) throw new Error("fedapay_not_configured");
  const base = resolveFedaPayBase(configuredMode, key);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const keyFingerprint = Array.from(new Uint8Array(digest).slice(0, 6))
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const keyType = /^sk_live_/i.test(key) ? "live_secret"
    : /^sk_(sandbox|test)_/i.test(key) ? "sandbox_secret" : "unrecognized_secret_format";

  // GET /v1/transactions is listed in the current official FedaPay API reference.
  // It verifies bearer authentication without creating or charging a transaction.
  const response = await fetch(`${base}/v1/transactions`, {
    method: "GET",
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    // Keep diagnostics useful without logging raw provider bodies, which may contain
    // customer or transaction data. Only a short, allow-listed machine error code survives.
    const responseText = await response.text().catch(() => "");
    let providerCode = "";
    try {
      const body = JSON.parse(responseText) as Record<string, unknown>;
      const nestedError = body.error && typeof body.error === "object"
        ? body.error as Record<string, unknown> : null;
      const candidate = body.code ?? nestedError?.code ?? body.type ?? body.error;
      if (typeof candidate === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate)) {
        providerCode = candidate;
      }
    } catch {
      // Non-JSON responses are represented by the HTTP status only.
    }
    console.error("FedaPay API key check rejected", {
      httpStatus: response.status,
      apiHost: new URL(base).hostname,
      keyType,
      keyLength: key.length,
      keyFingerprint,
      providerCode: providerCode || undefined,
    });
    throw new Error(response.status === 401 || response.status === 403
      ? `fedapay_invalid_credentials_http_${response.status}_${keyType}_${keyFingerprint}`
      : `fedapay_api_unavailable_http_${response.status}_${providerCode || "unknown"}_${keyFingerprint}`);
  }
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("fedapay_invalid_api_response");
  }
  const rows = payload["v1/transactions"] ?? payload.transactions ?? payload.data;
  return { authenticated: true, resource: "transactions", sampleCount: Array.isArray(rows) ? rows.length : null };
}
