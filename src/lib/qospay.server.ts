import { COUNTRIES } from "@/lib/countries";
/**
 * QOSPAY Merchant API client.
 *
 * Credentials are read only on the server. Never expose this module to browser
 * bundles and never log client secrets or bearer tokens.
 */
const DEFAULT_QOSPAY_BASE_URL = "https://api.qosgateway.qosic.net/qospay";

type QosEnvelope<T> = {
  data: T;
  message?: string;
  success?: boolean;
  responseCode?: string;
};

type QosLoginResponse = {
  token?: { token?: string; tokenExpiry?: string } | null;
  responseCode?: string;
  message?: string;
};

export type QosOperatorGroup = {
  countryCode: string;
  name: string;
  providerServiceType: string;
  currencies: string[];
  operators: Array<{
    operatorId: string;
    description?: string;
    category?: string;
    customerIdentificationType?: string;
  }>;
};

/** Select only collection routes matching the customer's country and currency. */
export function qosPayCollectionGroups(groups: QosOperatorGroup[], countryValue: string | null | undefined): QosOperatorGroup[] {
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const raw = String(countryValue ?? "").trim();
  const normalized = normalize(raw);
  const country = COUNTRIES.find((item) =>
    item.code.toLowerCase() === normalized ||
    normalize(item.name) === normalized ||
    item.dial === raw.replace(/\D/g, "")
  );
  if (!country) return [];
  const code = country.code.toUpperCase();
  const dial = country.dial;
  const countryName = normalize(country.name);
  return groups.filter((group) => {
    // QOSPAY responses may identify a country by ISO-2, international dial code,
    // or its display name. Compare all three without matching other countries
    // that happen to share the same currency.
    const providerCountry = String(group.countryCode ?? "").trim().toUpperCase();
    const providerDial = providerCountry.replace(/\D/g, "");
    const providerName = normalize(String(group.name ?? ""));
    const countryMatches = providerCountry === code ||
      providerDial === dial ||
      providerName === countryName;
    // Normalize separators/case in provider service labels (e.g. "Collection -
    // Funds Transfer") while still requiring a collection-capable route.
    const service = normalize(String(group.providerServiceType ?? "")).replace(/[^a-z]/g, "");
    const currencies = Array.isArray(group.currencies) ? group.currencies : [];
    const currencyMatches = currencies.some((currency) =>
      String(currency).trim().toUpperCase() === country.currency
    );
    return countryMatches && service.includes("collection") && currencyMatches &&
      Array.isArray(group.operators) && group.operators.length > 0;
  });
}

export type QosCollectionRequest = {
  amount: string;
  transRef: string;
  msisdn: string;
  operatorId: string;
  countryCode: string;
  currencyCode: string;
  firstName?: string;
  lastName?: string;
  customerEmail?: string;
};

export type QosCollectionResult = {
  code?: string;
  userMessage?: string;
  continuationUrl?: string | null;
  responseData?: Record<string, unknown> | null;
};

export type QosTransactionStatus = {
  transRef?: string;
  status?: string;
  responseCode?: string;
  providerReference?: string;
  requestedAmount?: string | number;
  amountPaid?: string | number;
  amount?: string | number;
  currencyCode?: string;
  [key: string]: unknown;
};

/** QOSPAY status uses requestedAmount for the merchant's submitted amount. */
export function getQosPayRequestedAmount(status: QosTransactionStatus): number {
  return Number(status.requestedAmount ?? status.amount);
}

export class QosPayError extends Error {
  constructor(message: string, readonly httpStatus?: number, readonly responseCode?: string) {
    super(message);
    this.name = "QosPayError";
  }
}

let cachedToken: { value: string; expiresAt: number } | null = null;
let loginInFlight: Promise<string> | null = null;

function apiBaseUrl(): string {
  const configured = process.env["QOSPAY_API_BASE_URL"]?.trim();
  return (configured || DEFAULT_QOSPAY_BASE_URL).replace(/\/+$/, "");
}

function credentials() {
  const clientKey = process.env["QOSPAY_CLIENT_KEY"]?.trim();
  const clientSecret = process.env["QOSPAY_CLIENT_SECRET"]?.trim();
  if (!clientKey || !clientSecret) {
    throw new QosPayError("La passerelle QOSPAY n'est pas encore configurée sur le serveur.");
  }
  return { clientKey, clientSecret };
}

async function parseJson(response: Response): Promise<Record<string, unknown>> {
  return await response.json().catch(() => ({})) as Record<string, unknown>;
}

async function login(): Promise<string> {
  const { clientKey, clientSecret } = credentials();
  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/login`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ clientKey, clientSecret }),
    signal: AbortSignal.timeout(15000),
  });
  const payload = await parseJson(response) as unknown as QosLoginResponse;
  const token = payload.token?.token;
  if (!response.ok || payload.responseCode !== "00" || typeof token !== "string" || !token) {
    throw new QosPayError(payload.message || "Authentification QOSPAY impossible.", response.status, payload.responseCode);
  }
  const expiry = payload.token?.tokenExpiry ? Date.parse(payload.token.tokenExpiry) : NaN;
  // Keep a safety margin; if expiry is missing, use a conservative 5-minute cache.
  const expiresAt = Number.isFinite(expiry) ? expiry - 30000 : Date.now() + 5 * 60 * 1000;
  cachedToken = { value: token, expiresAt };
  return token;
}

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 5000) return cachedToken.value;
  if (!loginInFlight) {
    loginInFlight = login().finally(() => { loginInFlight = null; });
  }
  return loginInFlight;
}

/** Retry one authenticated API call once after an expired bearer token (never retry login failures). */
async function authenticated<T>(path: string, init: RequestInit = {}): Promise<QosEnvelope<T>> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await accessToken();
    const response = await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
        Authorization: `Bearer ${token}`,
      },
      signal: init.signal ?? AbortSignal.timeout(20000),
    });
    const payload = await parseJson(response) as unknown as QosEnvelope<T>;
    if (response.status === 401 && attempt === 0) {
      cachedToken = null;
      continue;
    }
    if (!response.ok || payload.success !== true || payload.responseCode !== "00") {
      throw new QosPayError(payload.message || "La requête QOSPAY a échoué.", response.status, payload.responseCode);
    }
    return payload;
  }
  throw new QosPayError("La session QOSPAY a expiré. Réessayez après vérification.", 401, "401");
}

export async function listQosPayOperators(): Promise<QosOperatorGroup[]> {
  const result = await authenticated<QosOperatorGroup[]>("/api/v1/payment/operators/list");
  return Array.isArray(result.data) ? result.data : [];
}

/**
 * The caller must persist transRef before initiating a collection and must
 * reconcile the transaction by this same reference after timeouts/unknown outcomes.
 */
export async function requestQosPayCollection(input: QosCollectionRequest): Promise<QosCollectionResult> {
  if (!input.transRef.trim() || !/^[A-Za-z0-9_-]{8,80}$/.test(input.transRef)) {
    throw new QosPayError("Référence de transaction QOSPAY invalide.");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(input.amount) || Number(input.amount) <= 0) {
    throw new QosPayError("Montant de transaction QOSPAY invalide.");
  }
  if (!/^\d{8,15}$/.test(input.msisdn)) {
    throw new QosPayError("Numéro Mobile Money QOSPAY invalide.");
  }
  // QOSPAY operator IDs are provider-defined (e.g. SAYSWITCH), not fixed 2–5 character codes.
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(input.operatorId) || !/^[A-Z0-9]{2,5}$/i.test(input.countryCode) || !/^[A-Z]{3}$/i.test(input.currencyCode)) {
    throw new QosPayError("Configuration opérateur, pays ou devise QOSPAY invalide.");
  }
  const result = await authenticated<QosCollectionResult>("/api/v1/payment/collections/request", {
    method: "POST",
    body: JSON.stringify(input),
  });
  // The outer envelope confirms API acceptance only. Nested provider codes (including
  // 01, 96 and future provider-specific values) must be reconciled through transaction
  // status; they are not sufficient to declare a payment failed or successful.
  return result.data;
}

export async function getQosPayTransactionStatus(transRef: string): Promise<QosTransactionStatus> {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(transRef)) {
    throw new QosPayError("Référence de transaction QOSPAY invalide.");
  }
  const result = await authenticated<QosTransactionStatus>(
    `/api/v1/transactions/status/${encodeURIComponent(transRef)}`,
  );
  return result.data;
}

/** Accept only secure provider continuation URLs before redirecting a customer. */
export function getQosPayContinuationUrl(result: QosCollectionResult): string | null {
  if (!result.continuationUrl) return null;
  try {
    const url = new URL(result.continuationUrl);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Exposed for tests and diagnostics; contains no credentials. */
export function getQosPayApiBaseUrl(): string {
  return apiBaseUrl();
}
