const QOSPAY_BASE = "https://api.qosgateway.qosic.net/qospay";

type QosEnvelope<T> = {
  success?: boolean;
  responseCode?: string;
  message?: string;
  data?: T;
};

export type QosOperator = {
  operatorId: string;
  description: string;
  category?: string;
  customerIdentificationType?: "MSISDN" | "ACCOUNT_NUMBER" | "EITHER" | string;
};

export type QosCountry = {
  countryCode: string;
  name: string;
  providerServiceType: string;
  operators: QosOperator[];
  currencies: string[];
};

export function qospayProviderFailureCode(httpStatus: number, responseCode: string, message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes("no active providers") || normalized.includes("no provider found") || normalized.includes("operator not found") || normalized.includes("operator is not configured")) return "qospay_route_not_configured";
  if (normalized.includes("ip address not allowed") || normalized.includes("source ip")) return "qospay_ip_not_allowed";
  if (normalized.includes("service not available") || normalized.includes("service is not enabled") || normalized.includes("service not enabled")) return "qospay_service_not_enabled";
  if (normalized.includes("no dedicated wallet") || normalized.includes("no wallet is configured") || normalized.includes("wallet is not configured")) return "qospay_wallet_not_configured";
  if (normalized.includes("insufficient funds")) return "qospay_insufficient_merchant_balance";
  if (normalized.includes("currency")) return "qospay_currency_not_supported";
  if (normalized.includes("msisdn") || normalized.includes("account number")) return "qospay_customer_identifier_invalid";
  if (normalized.includes("amount") || normalized.includes("limit")) return "qospay_amount_or_limit_invalid";
  if (normalized.includes("provider invocation failed")) return "qospay_provider_invocation_failed";
  if (httpStatus >= 500) return "qospay_provider_unavailable";
  return `qospay_provider_http_${httpStatus || "unknown"}_code_${responseCode || "unknown"}`;
}

function credentials() {
  const clientKey = process.env["QOSPAY_CLIENT_KEY"]?.trim();
  const clientSecret = process.env["QOSPAY_CLIENT_SECRET"]?.trim();
  if (!clientKey || !clientSecret) throw new Error("qospay_not_configured");
  return { clientKey, clientSecret };
}

async function qosRequest<T>(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(`${QOSPAY_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    signal: init.signal ?? AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => null) as QosEnvelope<T> | null;
  if (!response.ok || !payload || payload.success !== true || payload.responseCode !== "00") {
    const message = typeof payload?.message === "string" ? payload.message.slice(0, 180) : "provider_request_failed";
    const code = qospayProviderFailureCode(response.status, String(payload?.responseCode ?? ""), message);
    console.error("QOSPAY API request failed", { path, status: response.status, responseCode: payload?.responseCode ?? "unknown", code, message });
    throw new Error(code);
  }
  return payload.data as T;
}

export function qospayAuthFailureCode(httpStatus: number, responseCode: string, message: string) {
  const normalized = message.toLowerCase();
  if (httpStatus === 401 || responseCode === "401") {
    if (normalized.includes("api key")) return "qospay_auth_401_invalid_api_key";
    if (normalized.includes("login information") || normalized.includes("password")) return "qospay_auth_401_invalid_secret";
    return "qospay_auth_401_unauthorized";
  }
  if (httpStatus === 403 || responseCode === "403") {
    if (normalized.includes("locked")) return "qospay_auth_403_account_locked";
    if (normalized.includes("not active") || normalized.includes("inactive")) return "qospay_auth_403_account_inactive";
    if (normalized.includes("service not available") || normalized.includes("service is not enabled")) return "qospay_auth_403_service_not_enabled";
    if (normalized.includes("ip address") || normalized.includes("source ip")) return "qospay_auth_403_ip_not_allowed";
    return "qospay_auth_403_forbidden";
  }
  if (httpStatus >= 500) return `qospay_auth_${httpStatus}_provider_unavailable`;
  return `qospay_auth_${httpStatus || "unknown"}_response_${responseCode || "unknown"}`;
}

let cachedQosPayToken: string | null = null;
let cachedQosPayTokenUntil = 0;
let qosPayTokenRequest: Promise<string> | null = null;
let qosPayAuthBlockedUntil = 0;

function tokenCacheExpiry(token: string) {
  // Respect an explicit JWT exp claim when QOSPAY provides one.
  try {
    const payload = token.split(".")[1];
    if (payload) {
      const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
      const claims = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="))) as { exp?: number };
      if (typeof claims.exp === "number" && Number.isFinite(claims.exp)) return Math.max(Date.now(), claims.exp * 1000 - 30_000);
    }
  } catch {
    // Opaque tokens are cached only briefly; the provider remains authoritative.
  }
  return Date.now() + 15_000;
}

export async function qosPayToken() {
  const { clientKey, clientSecret } = credentials();
  const now = Date.now();
  if (cachedQosPayToken && cachedQosPayTokenUntil > now) return cachedQosPayToken;
  if (qosPayAuthBlockedUntil > now) throw new Error("qospay_auth_429_response_429");
  if (qosPayTokenRequest) return qosPayTokenRequest;

  qosPayTokenRequest = (async () => {
    let response: Response;
    try {
      response = await fetch(`${QOSPAY_BASE}/api/v1/auth/login`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ clientKey, clientSecret }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new Error("qospay_auth_network_error");
    }
    const payload = await response.json().catch(() => null) as {
      responseCode?: string;
      message?: string;
      token?: { token?: string };
    } | null;
    const token = payload?.token?.token;
    if (!response.ok || payload?.responseCode !== "00" || typeof token !== "string" || !token) {
      const code = qospayAuthFailureCode(
        response.status,
        String(payload?.responseCode ?? ""),
        typeof payload?.message === "string" ? payload.message : "",
      );
      if (response.status === 429) {
        const retryAfter = response.headers.get("retry-after");
        const retrySeconds = retryAfter && /^\d+(?:\.\d+)?$/.test(retryAfter) ? Number(retryAfter) : 15;
        qosPayAuthBlockedUntil = Date.now() + Math.max(5, Math.min(retrySeconds, 300)) * 1000;
      }
      console.error("QOSPAY authentication rejected", { httpStatus: response.status, responseCode: payload?.responseCode ?? "missing", code });
      throw new Error(code);
    }
    cachedQosPayToken = token;
    cachedQosPayTokenUntil = tokenCacheExpiry(token);
    qosPayAuthBlockedUntil = 0;
    return token;
  })();

  try {
    return await qosPayTokenRequest;
  } finally {
    qosPayTokenRequest = null;
  }
}

export async function discoverQosPayOperators(accessToken?: string) {
  const token = accessToken ?? await qosPayToken();
  const data = await qosRequest<QosCountry[]>("/api/v1/payment/operators/list", token);
  if (!Array.isArray(data)) throw new Error("qospay_invalid_operator_response");
  return data.map((country) => ({
    ...country,
    operators: Array.isArray(country.operators) ? country.operators : [],
    currencies: Array.isArray(country.currencies) ? country.currencies : [],
  }));
}

export async function requestQosPayCollection(input: {
  amount: number;
  transRef: string;
  msisdn: string;
  operatorId: string;
  countryCode: string;
  currencyCode: string;
  firstName?: string;
  lastName?: string;
  customerEmail?: string;
  accessToken?: string;
}) {
  if (!Number.isFinite(input.amount) || input.amount <= 0 || !/^[-A-Za-z0-9_:]{8,100}$/.test(input.transRef)) {
    throw new Error("qospay_invalid_payment");
  }
  const token = input.accessToken ?? await qosPayToken();
  return qosRequest<{
    code?: string;
    userMessage?: string;
    continuationUrl?: string | null;
    responseData?: Record<string, unknown> | null;
  }>("/api/v1/payment/collections/request", token, {
    method: "POST",
    body: JSON.stringify({
      amount: input.amount.toFixed(2),
      transRef: input.transRef,
      msisdn: input.msisdn,
      operatorId: input.operatorId,
      countryCode: input.countryCode,
      currencyCode: input.currencyCode.toUpperCase(),
      ...(input.firstName ? { firstName: input.firstName } : {}),
      ...(input.lastName ? { lastName: input.lastName } : {}),
      ...(input.customerEmail ? { customerEmail: input.customerEmail } : {}),
    }),
  });
}

export async function getQosPayTransactionStatus(transRef: string) {
  const token = await qosPayToken();
  return qosRequest<{
    status: "PENDING" | "SUCCESSFUL" | "FAILED" | string;
    responseCode?: string;
    transRef: string;
    providerReference?: string | null;
    requestedAmount?: string | number;
    amountPaid?: string | number;
  }>(`/api/v1/transactions/status/${encodeURIComponent(transRef)}`, token);
}
