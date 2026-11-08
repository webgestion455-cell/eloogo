/**
 * QOSPAY Merchant API client.
 *
 * Credentials are read only on the server. Never expose this module to browser
 * bundles and never log client secrets or bearer tokens.
 */
import { COUNTRIES } from "@/lib/countries";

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



/** Keep collection routes matching the country (QOSPAY uses dialling codes) and XOF. */
export function qosPayCollectionGroups(groups: QosOperatorGroup[], countryValue?: string | null): QosOperatorGroup[] {
  if (!Array.isArray(groups) || !countryValue) return [];
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  const requested = normalize(countryValue);
  const country = COUNTRIES.find((item) =>
    normalize(item.code) === requested
    || normalize(item.dial) === requested
    || normalize(item.name) === requested
  );
  if (!country || country.currency !== "XOF") return [];
  const acceptedCountryCodes = new Set([normalize(country.code), normalize(country.dial), normalize(country.name)]);
  return groups
    .filter((group) =>
      acceptedCountryCodes.has(normalize(String(group.countryCode ?? "")))
      && normalize(String(group.providerServiceType ?? "")).includes("COLLECTION")
      && Array.isArray(group.currencies)
      && group.currencies.some((currency) => normalize(String(currency)) === "XOF")
      && Array.isArray(group.operators)
      && group.operators.length > 0
    )
    // All checkout callers use currencies[0]; normalize to the one currency
    // supported by these collection flows so provider ordering cannot change it.
    .map((group) => ({ ...group, currencies: ["XOF"] }));
}

/** Convert a national number to the digits-only international format expected by QosPay. */
export function normalizeQosPayMsisdn(value: string, countryValue: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  const normalize = (input: string) => input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  const requested = normalize(countryValue);
  const country = COUNTRIES.find((item) =>
    normalize(item.code) === requested || normalize(item.dial) === requested || normalize(item.name) === requested
  );
  if (!country) throw new QosPayError("Pays non pris en charge par QOSPAY.");
  const dial = country.dial.replace(/\D/g, "");
  if (!dial) throw new QosPayError("Indicatif téléphonique QOSPAY indisponible.");
  if (!digits.startsWith(dial)) {
    if (digits.length < 8 || digits.length > 10) throw new QosPayError("Numéro Mobile Money QOSPAY invalide.");
    digits = dial + digits;
  }
  if (!/^\d{11,15}$/.test(digits)) throw new QosPayError("Numéro Mobile Money QOSPAY invalide.");
  return digits;
}

/** Generate a provider-safe reference (QOSPAY Merchant API limit: 18 characters). */
export function createQosPayTransactionReference(): string {
  return `ELG${crypto.randomUUID().replace(/-/g, "").slice(0, 15).toUpperCase()}`;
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

/** Normalize provider finality conservatively. Unknown values require reconciliation, never failure/success. */
export type QosPayNormalizedStatus = "PENDING" | "SUCCESSFUL" | "FAILED" | "REVIEW_REQUIRED";
export function normalizeQosPayTransactionStatus(status: QosTransactionStatus): QosPayNormalizedStatus {
  const raw = String(status.status ?? status.responsemsg ?? status.responseMessage ?? status.message ?? "").trim().toUpperCase();
  const code = String(status.responseCode ?? status.responsecode ?? "").trim();
  const providerReference = String(status.providerReference ?? status.providerRef ?? "").trim();
  // QOSPAY sandbox/test references must never settle a live ElooGo purchase.
  if (/(?:^|_)TEST$/i.test(providerReference) || status.testMode === true || String(status.environment ?? "").toLowerCase() === "test") {
    return "REVIEW_REQUIRED";
  }
  if (["SUCCESSFUL", "SUCCESS", "PAID", "COMPLETED"].includes(raw)) return "SUCCESSFUL";
  if (["PENDING", "PROCESSING", "INITIATED", "IN_PROGRESS", "INPROGRESS", "ACCEPTED"].includes(raw)) return "PENDING";
  if (["FAILED", "FAILURE", "DECLINED", "CANCELLED", "CANCELED", "EXPIRED", "REVERSED", "REFUNDED"].includes(raw)
    || ["10", "100", "529", "515", "527", "682", "849", "95", "-1"].includes(code)) return "FAILED";
  if (code === "33" || /REVIEW|UNKNOWN|TIMEOUT|NOT FOUND/.test(raw)) return "REVIEW_REQUIRED";
  return "REVIEW_REQUIRED";
}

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

/** Translate documented QOSPAY collection rejection codes into customer-safe French messages. */
export function getQosPayFailureMessage(error: unknown): string {
  const code = error && typeof error === "object" && "responseCode" in error
    ? String(error.responseCode ?? "").trim()
    : "";
  const rawMessage = error instanceof Error ? error.message : "";
  if (["529", "10"].includes(code) || /insufficient|low balance|solde insuffisant|fonds insuffisants/i.test(rawMessage)) {
    return "Solde insuffisant sur votre compte Mobile Money. Rechargez votre compte puis réessayez.";
  }
  if (code === "515" || /wrong network|another network|réseau différent/i.test(rawMessage)) {
    return "Ce numéro ne correspond pas à l'opérateur sélectionné. Vérifiez l'opérateur et le numéro.";
  }
  if (code === "8" || /password_error|wrong pin|pin incorrect/i.test(rawMessage)) {
    return "Le code PIN Mobile Money saisi sur votre téléphone est incorrect. Relancez une demande et vérifiez votre PIN.";
  }
  if (code === "7" || /locked_error|account locked|compte bloqué/i.test(rawMessage)) {
    return "Votre compte Mobile Money semble bloqué. Contactez votre opérateur avant de réessayer.";
  }
  if (code === "30" || /default_newpassword_error/i.test(rawMessage)) {
    return "Votre compte Mobile Money nécessite une mise à jour de son code secret. Contactez votre opérateur avant de réessayer.";
  }
  if (code === "4") {
    return "L'opérateur n'a pas autorisé cette opération. Vérifiez l'état de votre compte Mobile Money ou contactez son support.";
  }
  if (code === "682") {
    return "Une erreur technique est survenue chez l'opérateur. Aucun paiement n'a été confirmé ; réessayez ultérieurement.";
  }
  if (code === "527" || /resource_not_found|network issue|network unavailable/i.test(rawMessage)) {
    return "Le réseau de l'opérateur est momentanément indisponible. Aucun paiement n'a été confirmé. Réessayez plus tard.";
  }
  if (code === "849" || /validation check|validation failed/i.test(rawMessage)) {
    return "Les informations de paiement n'ont pas été acceptées. Vérifiez le numéro et l'opérateur.";
  }
  if (code === "401" || /unauthorized|authentication/i.test(rawMessage)) {
    return "Le service de paiement est temporairement indisponible. Contactez le support ElooGo.";
  }
  if (code === "100" || code === "95" || code === "-1" || /transaction failed|couldnt be completed/i.test(rawMessage)) {
    return "L'opérateur n'a pas pu effectuer ce paiement. Aucun montant n'a été confirmé comme débité.";
  }
  if (code === "96" || /could not complete your request at this time/i.test(rawMessage)) {
    return "QOSPAY n'a pas confirmé le lancement de cette demande (code 96). Le paiement reste à vérifier ; ne relancez pas avant le contrôle de son statut.";
  }
  if (code === "33" || /contact qos/i.test(rawMessage)) {
    return "QOSPAY doit vérifier cette transaction. Ne relancez pas le paiement avant confirmation du support.";
  }
  return "Le prestataire a refusé ou n'a pas pu traiter la demande. Aucun crédit ElooGo n'a été ajouté.";
}

let cachedToken: { value: string; expiresAt: number } | null = null;
let loginInFlight: Promise<string> | null = null;

function apiBaseUrl(): string {
  const configured = process.env["QOSPAY_API_BASE_URL"]?.trim();
  const value = (configured || DEFAULT_QOSPAY_BASE_URL).replace(/\/+$/, "");
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new QosPayError("URL API QOSPAY invalide."); }
  if (parsed.protocol !== "https:" || !(parsed.hostname === "qosic.net" || parsed.hostname.endsWith(".qosic.net"))) {
    throw new QosPayError("L'API QOSPAY doit utiliser un domaine Qosic HTTPS autorisé.");
  }
  return parsed.toString().replace(/\/+$/, "");
}

function credentials() {
  const clientKey = process.env["QOSPAY_CLIENT_KEY"]?.trim();
  const clientSecret = process.env["QOSPAY_CLIENT_SECRET"]?.trim();
  if (!clientKey || !clientSecret) {
    throw new QosPayError("La passerelle QOSPAY n'est pas encore configurée sur le serveur.");
  }
  return { clientKey, clientSecret };
}

/** Production collections are fail-closed until QOSIC supplies confirmed live credentials. */
export function isQosPayLiveEnabled(): boolean {
  return process.env["QOSPAY_ENV"]?.trim().toLowerCase() === "live"
    && process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"]?.trim().toLowerCase() === "true";
}

export function assertQosPayLiveCollectionEnabled(): void {
  if (!isQosPayLiveEnabled()) {
    throw new QosPayError("Les encaissements QOSPAY restent désactivés jusqu'à confirmation des identifiants et de l'accès aux encaissements de production par QOSIC.");
  }
}

function safeProviderMessage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value.slice(0, 180).replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]").replace(/\b\+?\d[\d\s().-]{6,}\d\b/g, "[phone]").replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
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
  console.info("QOSPAY auth result", { httpStatus: response.status, responseCode: payload.responseCode ?? null, tokenReceived: Boolean(token), providerMessage: safeProviderMessage(payload.message) });
  if (!response.ok || payload.responseCode !== "00" || typeof token !== "string" || !token) {
    // Preserve provider status/code without persisting free-form provider messages.
    throw new QosPayError("QOSPAY_AUTH_REJECTED", response.status, payload.responseCode);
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
    console.info("QOSPAY API result", { path, httpStatus: response.status, responseCode: payload.responseCode ?? null, success: payload.success ?? null, providerMessage: safeProviderMessage(payload.message) });
    if (response.status === 401 && attempt === 0) {
      cachedToken = null;
      continue;
    }
    if (!response.ok || payload.success !== true || payload.responseCode !== "00") {
      throw new QosPayError("QOSPAY_API_REJECTED", response.status, payload.responseCode);
    }
    return payload;
  }
  throw new QosPayError("La session QOSPAY a expiré. Réessayez après vérification.", 401, "401");
}

export async function listQosPayOperators(): Promise<QosOperatorGroup[]> {
  const result = await authenticated<QosOperatorGroup[]>("/api/v1/payment/operators/list");
  const groups = Array.isArray(result.data) ? result.data : [];
  console.info("QOSPAY operator discovery payload", {
    groupCount: groups.length,
    groups: groups.map((group) => ({ countryCode: group.countryCode ?? null, name: group.name ?? null, providerServiceType: group.providerServiceType ?? null, currencies: Array.isArray(group.currencies) ? group.currencies : [], operatorCount: Array.isArray(group.operators) ? group.operators.length : 0, operatorIds: Array.isArray(group.operators) ? group.operators.map((operator) => operator.operatorId) : [] })),
  });
  return groups;
}


/** Resolve a customer-collection route from the merchant's live operator discovery.
 * Never trust an operator/country/currency tuple supplied by the browser.
 */
export async function resolveQosPayCollectionOperator(countryValue: string | null | undefined, operatorId: string | null | undefined) {
  if (!countryValue || !operatorId) return null;
  const groups = qosPayCollectionGroups(await listQosPayOperators(), countryValue);
  for (const group of groups) {
    const operator = group.operators.find((item) => item.operatorId === operatorId);
    const currencyCode = group.currencies.find((currency) => currency.toUpperCase() === "XOF");
    if (operator && currencyCode) {
      return {
        operatorId: operator.operatorId,
        description: operator.description || operator.operatorId,
        countryCode: group.countryCode,
        currencyCode,
      };
    }
  }
  return null;
}

async function persistCollectionTrace(input: QosCollectionRequest, details: Record<string, unknown>): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("payment_events").upsert({
      id: `qospay_request_${input.transRef}`,
      type: "qospay.collection.request",
      payload: {
        transRef: input.transRef,
        amount: input.amount,
        operatorId: input.operatorId,
        countryCode: input.countryCode.toUpperCase(),
        currencyCode: input.currencyCode.toUpperCase(),
        msisdnLength: input.msisdn.length,
        ...details,
        recordedAt: new Date().toISOString(),
      } as never,
    }, { onConflict: "id" });
    if (error) console.error("QOSPAY collection trace persistence failed", { transRef: input.transRef, code: error.code });
  } catch (error) {
    // A trace-write outage must never turn a provider-accepted collection into
    // an apparent failure that could encourage a duplicate debit attempt.
    console.error("QOSPAY collection trace persistence unavailable", { transRef: input.transRef, errorName: error instanceof Error ? error.name : "unknown" });
  }
}

async function persistCollectionIntent(input: QosCollectionRequest): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("payment_events").insert({
    id: `qospay_intent_${input.transRef}`,
    type: "qospay.collection.intent",
    payload: {
      transRef: input.transRef,
      amount: input.amount,
      operatorId: input.operatorId,
      countryCode: input.countryCode.toUpperCase(),
      currencyCode: input.currencyCode.toUpperCase(),
      msisdnLength: input.msisdn.length,
      recordedAt: new Date().toISOString(),
    } as never,
  });
  if (error) {
    console.error("QOSPAY collection intent persistence failed", { transRef: input.transRef, code: error.code });
    throw new QosPayError("Impossible d'enregistrer la référence du paiement avant son envoi.", 0, "PERSISTENCE_FAILED");
  }
}

function collectionProviderReference(result: QosCollectionResult): string | null {
  const data = result.responseData;
  if (!data || typeof data !== "object") return null;
  for (const key of ["providerReference", "providerRef", "transactionId", "transactionReference", "transRef", "reference"]) {
    const value = data[key];
    if (typeof value === "string" && value.length <= 120) return value;
  }
  return null;
}

/**
 * The caller must persist transRef before initiating a collection and must
 * reconcile the transaction by this same reference after timeouts/unknown outcomes.
 */
export async function requestQosPayCollection(input: QosCollectionRequest): Promise<QosCollectionResult> {
  assertQosPayLiveCollectionEnabled();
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
  console.info("QOSPAY collection request", { transRef: input.transRef, amount: input.amount, operatorId: input.operatorId, countryCode: input.countryCode, currencyCode: input.currencyCode, msisdnLength: input.msisdn.length });
  // The Merchant API guide requires a durable reference before any financial POST.
  await persistCollectionIntent(input);
  try {
    const envelope = await authenticated<QosCollectionResult>("/api/v1/payment/collections/request", {
      method: "POST",
      body: JSON.stringify(input),
    });
    const result = envelope.data;
    await persistCollectionTrace(input, {
      outcome: "accepted_by_api",
      httpAccepted: true,
      responseCode: envelope.responseCode ?? null,
      providerCode: result?.code ?? null,
      providerMessage: safeProviderMessage(result?.userMessage),
      providerReference: collectionProviderReference(result),
      continuationUrlReceived: Boolean(result?.continuationUrl),
      responseDataKeys: result?.responseData && typeof result.responseData === "object" ? Object.keys(result.responseData) : [],
    });
    console.info("QOSPAY collection accepted", { transRef: input.transRef, code: result?.code ?? null, providerReference: collectionProviderReference(result), continuationUrlReceived: Boolean(result?.continuationUrl), responseDataKeys: result?.responseData && typeof result.responseData === "object" ? Object.keys(result.responseData) : [] });
    // API acceptance is not payment success. The authenticated status endpoint
    // remains the only authority for final payment confirmation.
    return result;
  } catch (error) {
    await persistCollectionTrace(input, {
      outcome: "request_error",
      httpStatus: error && typeof error === "object" && "httpStatus" in error ? error.httpStatus : null,
      responseCode: error && typeof error === "object" && "responseCode" in error ? error.responseCode : null,
      providerMessage: safeProviderMessage(error instanceof Error ? error.message : null),
      errorName: error instanceof Error ? error.name : "unknown",
    });
    throw error;
  }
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
    const trustedHost = url.hostname === "qosic.net" || url.hostname.endsWith(".qosic.net")
      || url.hostname === "qosic.com" || url.hostname.endsWith(".qosic.com");
    return url.protocol === "https:" && trustedHost ? url.toString() : null;
  } catch {
    return null;
  }
}


export type QosHostedCheckoutInput = {
  amount: number;
  transRef: string;
  returnUrl: string;
  email: string;
  phoneNumber: string;
  firstName?: string;
  lastName?: string;
  country?: string;
  address?: string;
  locality?: string;
};

/**
 * QOSPAY hosted Checkout (Mobile Money + card).
 * The dedicated checkout key takes precedence; the Merchant API client key is
 * used as a compatibility fallback so existing QOSPAY credentials can be tested.
 */
export async function createQosPayHostedCheckout(input: QosHostedCheckoutInput): Promise<string> {
  assertQosPayLiveCollectionEnabled();
  const qosKey = (process.env["QOSPAY_CHECKOUT_KEY"] || "").trim();
  if (!qosKey) throw new QosPayError("La clé QOSPAY Checkout n'est pas configurée.");
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > 25000000) throw new QosPayError("Montant Checkout QOSPAY invalide.");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(input.transRef)) throw new QosPayError("Référence Checkout QOSPAY invalide.");
  const phoneNumber = input.phoneNumber.replace(/[^0-9]/g, "");
  if (!/^\d{8,15}$/.test(phoneNumber)) throw new QosPayError("Numéro de téléphone client invalide.");
  const response = await fetch("https://b-card.qosic.net/public/v1/initTransaction", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "all",
      transref: input.transRef,
      qosKey,
      returnUrl: input.returnUrl,
      amountDetails: { totalAmount: input.amount, currency: "XOF" },
      saleDetails: {
        firstName: (input.firstName || "Client").slice(0, 60),
        lastName: (input.lastName || "ElooGo").slice(0, 60),
        title: "Mr",
        address1: (input.address || "Cotonou").slice(0, 100),
        locality: (input.locality || "Cotonou").slice(0, 60),
        postalCode: "229",
        country: input.country || "Benin",
        district: "Bj",
        email: input.email || "contact@eloogo.app",
        phoneNumber,
        phoneType: "cel",
      },
    }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await parseJson(response);
  const url = payload.url ?? (payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>).url : undefined);
  if (!response.ok || typeof url !== "string") {
    const message = safeProviderMessage(payload.message ?? payload.error);
    console.error("QOSPAY hosted Checkout initialization failed", { httpStatus: response.status, responseKeys: Object.keys(payload), providerMessage: message });
    throw new QosPayError(message || "Initialisation du Checkout QOSPAY impossible.", response.status);
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !/(^|\.)qosic\.(net|com)$/i.test(parsed.hostname)) throw new Error("invalid");
    return parsed.toString();
  } catch {
    throw new QosPayError("URL de paiement QOSPAY invalide.");
  }
}

/** Exposed for tests and diagnostics; contains no credentials. */
export function getQosPayApiBaseUrl(): string {
  return apiBaseUrl();
}
