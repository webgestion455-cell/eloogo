import { createServerFn } from "@tanstack/react-start";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveAvailableOrderPaymentMethods } from "@/lib/order-payment-methods";
import { z } from "zod";
// The privileged Supabase client is imported only inside server handlers below.
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { guardPublicSubmission } from "@/lib/public-abuse-protection.server";

function qosOperatorMethodId(operatorId: string, description?: string): string | null {
  const label = (operatorId + " " + (description ?? "")).toUpperCase();
  if (/MTN/.test(label)) return "mtn_momo";
  if (/MOOV/.test(label)) return "moov_money";
  if (/CELTIIS|SBIN/.test(label)) return "celtiis_cash";
  return null;
}

function tenantCountryCode(settings: Record<string, unknown>): string {
  const raw = String(settings.country_code ?? settings.country ?? "").trim();
  const normalized = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/gi, "").toUpperCase();
  if (normalized === "BJ" || normalized === "BENIN") return "BJ";
  if (normalized === "CI" || normalized === "COTEDIVOIRE" || normalized === "IVORYCOAST") return "CI";
  if (normalized === "TG" || normalized === "TOGO") return "TG";
  if (normalized === "SN" || normalized === "SENEGAL") return "SN";
  if (normalized === "BF" || normalized === "BURKINAFASO") return "BF";
  if (normalized === "ML" || normalized === "MALI") return "ML";
  return /^[A-Z]{2}$/.test(normalized) ? normalized : "";
}

const ItemSchema = z.object({
  item_id: z.string().uuid(),
  qty: z.number().int().min(1).max(50),
});

const CheckoutInput = z.object({
  slug: z.string().min(1),
  website: z.string().max(200).optional().default(""),
  type: z.enum(["dine_in", "takeaway", "delivery"]),
  name: z.string().trim().min(1),
  phone: z.string().trim().min(1),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional().default(""),
  lat: z.number().optional().nullable(),
  lng: z.number().optional().nullable(),
  zone: z.string().uuid().optional().nullable(),
  table: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  items: z.array(ItemSchema).min(1),
  promo: z.string().optional().default(""),
  paymentMethod: z.enum(["cash", "mobile_money", "card", "transfer"]),
  operatorId: z.string().trim().max(80).optional(),
});

/** Safe manual payment instructions for the holder of a valid order-tracking token. */
export const getManualOrderPaymentInstructions = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ trackingToken: z.string().regex(/^[a-f0-9]{32}$/i) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: order } = await db.from("orders")
      .select("tenant_id,payment_method,payment_status")
      .eq("tracking_token", data.trackingToken)
      .maybeSingle();
    if (!order || order.payment_status === "paid" || order.payment_status !== "unpaid") return null;
    const { data: tenant } = await db.from("tenants")
      .select("settings")
      .eq("id", order.tenant_id)
      .eq("status", "active")
      .maybeSingle();
    const settings = (tenant?.settings ?? {}) as Record<string, unknown>;
    if (settings.payment_collection_mode !== "direct") return null;

    if (order.payment_method === "mobile_money") {
      const { data: secrets } = await db.from("tenant_payment_secrets")
        .select("fedapay_secret_key")
        .eq("tenant_id", order.tenant_id)
        .maybeSingle();
      if (secrets?.fedapay_secret_key || typeof settings.direct_mobile_money_phone !== "string" || settings.direct_mobile_money_phone.trim().length < 6) return null;
      return {
        method: "mobile_money" as const,
        operator: String(settings.direct_mobile_money_operator ?? ""),
        phone: settings.direct_mobile_money_phone,
        holder: String(settings.direct_mobile_money_holder ?? ""),
      };
    }
    if (order.payment_method === "transfer" && typeof settings.direct_bank_account === "string" && settings.direct_bank_account.trim().length >= 4) {
      return {
        method: "transfer" as const,
        bankName: String(settings.direct_bank_name ?? ""),
        account: settings.direct_bank_account,
        holder: String(settings.direct_bank_holder ?? ""),
      };
    }
    return null;
  });

/** Public-safe list of payment methods that are enabled AND actually configured on the server. */
export const getAvailableOrderPaymentMethods = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().trim().min(1).max(100) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: tenant, error } = await db.from("tenants")
      .select("id,currency,settings,status")
      .eq("slug", data.slug.toLowerCase())
      .maybeSingle();
    if (error || !tenant || tenant.status !== "active") return { methods: [] as string[] };

    const settings = (tenant.settings ?? {}) as Record<string, unknown>;
    const configured = Array.isArray(settings.payment_methods) ? settings.payment_methods : [];
    const collectionMode = settings.payment_collection_mode === "direct" ? "direct" : "platform";
    const [secretsResult, visible, qosProviderResult, qosMerchantResult, qosAccountResult,
      kkiapayProviderResult, kkiapayAccountResult, kkiapayCoverageResult, fedapayProviderResult, qosCoverageResult, qosMethodsResult, kkiapayMethodsResult] = await Promise.all([
      db.from("tenant_payment_secrets").select("fedapay_secret_key").eq("tenant_id", tenant.id).maybeSingle(),
      import("@/lib/payment-visibility.server").then((m) => m.visibleMethods()),
      db.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "qospay").maybeSingle(),
      db.from("merchant_payment_settings").select("enabled,collection_mode").eq("tenant_id", tenant.id).maybeSingle(),
      db.from("merchant_payment_accounts").select("account_status").eq("tenant_id", tenant.id).eq("provider_id", "qospay").maybeSingle(),
      db.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "kkiapay").maybeSingle(),
      db.from("merchant_payment_accounts").select("account_status").eq("tenant_id", tenant.id).eq("provider_id", "kkiapay").maybeSingle(),
      db.from("payment_countries").select("id").eq("provider_id", "kkiapay")
        .eq("merchant_country", tenantCountryCode((settings as Record<string, unknown>)))
        .eq("payer_country", tenantCountryCode((settings as Record<string, unknown>)))
        .eq("currency", String(tenant.currency ?? "").toUpperCase())
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true).limit(1),
      db.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "fedapay").maybeSingle(),
      db.from("payment_countries").select("id").eq("provider_id", "qospay")
        .eq("merchant_country", tenantCountryCode((settings as Record<string, unknown>)))
        .eq("payer_country", tenantCountryCode((settings as Record<string, unknown>)))
        .eq("currency", String(tenant.currency ?? "").toUpperCase())
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true).limit(1),
      db.from("provider_payment_methods").select("method_id").eq("provider_id", "qospay")
        .eq("country_code", tenantCountryCode((settings as Record<string, unknown>)))
        .eq("currency", String(tenant.currency ?? "").toUpperCase())
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true),
      db.from("provider_payment_methods").select("method_id").eq("provider_id", "kkiapay")
        .eq("country_code", tenantCountryCode((settings as Record<string, unknown>)))
        .eq("currency", String(tenant.currency ?? "").toUpperCase())
        .in("method_id", ["mtn_momo", "moov_money", "celtiis_cash", "orange_money", "free_money", "tmoney", "visa", "mastercard"])
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true),
    ]);
    const secrets = secretsResult.data;
    const tenantCountry = String((settings as Record<string, unknown>).country_code ?? (settings as Record<string, unknown>).country ?? "");
    const kkiapayAvailable = Boolean(collectionMode === "platform" && process.env["KKIAPAY_PUBLIC_KEY"] && process.env["KKIAPAY_PRIVATE_KEY"]
      && process.env["KKIAPAY_SECRET"] && process.env["KKIAPAY_WEBHOOK_SECRET"] && process.env["KKIAPAY_ENV"] === "live" && kkiapayProviderResult.data?.enabled
      && kkiapayProviderResult.data.environment === "live"
      && kkiapayProviderResult.data.account_status === "active"
      && kkiapayProviderResult.data.api_status === "connected"
      && !kkiapayProviderResult.data.maintenance
      && qosMerchantResult.data?.enabled === true
      && qosMerchantResult.data.collection_mode === "platform_authorized"
      && kkiapayAccountResult.data?.account_status === "active"
      && (kkiapayCoverageResult.data?.length ?? 0) > 0
      && (kkiapayMethodsResult.data?.length ?? 0) > 0);
    const qosAuthorized = Boolean(collectionMode === "platform" && qosProviderResult.data?.enabled
      && qosProviderResult.data.environment === "live"
      && qosProviderResult.data.account_status === "active"
      && qosProviderResult.data.api_status === "connected"
      && process.env["QOSPAY_ENV"] === "live"
      && !qosProviderResult.data.maintenance
      && qosMerchantResult.data?.enabled === true
      && qosMerchantResult.data.collection_mode === "platform_authorized"
      && qosAccountResult.data?.account_status === "active"
      && (qosCoverageResult.data?.length ?? 0) > 0
      && (qosMethodsResult.data?.length ?? 0) > 0
      && tenantCountry);
    let qosOperators: Array<{ operatorId: string; description: string }> = [];
    if (qosAuthorized && String(tenant.currency ?? "").toUpperCase() === "XOF") {
      try {
        const qos = await import("@/lib/qospay.server");
        const groups = qos.qosPayCollectionGroups(await qos.listQosPayOperators(), tenantCountry);
        const confirmedMethods = new Set((qosMethodsResult.data ?? []).map((row) => String(row.method_id)));
        qosOperators = groups.flatMap((group) => group.operators
          .filter((operator) => {
            const methodId = qosOperatorMethodId(operator.operatorId, operator.description);
            return Boolean(methodId && confirmedMethods.has(methodId));
          })
          .map((operator) => ({
            operatorId: operator.operatorId,
            description: operator.description || operator.operatorId,
          })));
      } catch (error) {
        console.warn("QOSPAY order operators unavailable", error instanceof Error ? error.name : "unknown");
      }
    }
    const fedapayReady = Boolean(fedapayProviderResult.data?.enabled
      && fedapayProviderResult.data.environment === "live" && process.env["FEDAPAY_ENV"] === "live"
      && fedapayProviderResult.data.account_status === "active"
      && fedapayProviderResult.data.api_status === "connected"
      && !fedapayProviderResult.data.maintenance);
    const fedapayKey = tenantCountryCode(settings) === "BJ" ? undefined : collectionMode === "platform"
      ? (fedapayReady ? process.env["FEDAPAY_SECRET_KEY"] : undefined)
      : secrets?.fedapay_secret_key;
    const manualMobileMoneyConfigured = collectionMode === "direct"
      && !fedapayKey
      && typeof settings.direct_mobile_money_phone === "string"
      && settings.direct_mobile_money_phone.trim().length >= 6;
    const manualBankConfigured = collectionMode === "direct"
      && typeof settings.direct_bank_account === "string"
      && settings.direct_bank_account.trim().length >= 4;
    const { data: features, error: featureError } = await db.rpc("tenant_features", { _tenant: tenant.id });
    const onlinePaymentsAllowed = !featureError && (features as Record<string, unknown> | null)?.["online_payments"] === true;
    const methods = resolveAvailableOrderPaymentMethods(configured, String(tenant.currency ?? "XOF"), {
      card: onlinePaymentsAllowed && collectionMode === "platform" && visible.card && Boolean(kkiapayAvailable && (kkiapayMethodsResult.data ?? []).some((row) => ["visa", "mastercard"].includes(String(row.method_id)))),
      mobile_money: manualMobileMoneyConfigured || (onlinePaymentsAllowed && (collectionMode === "direct" ? Boolean(fedapayKey) : visible.mobile_money && (qosOperators.length > 0 || Boolean(kkiapayAvailable && (kkiapayMethodsResult.data ?? []).some((row) => ["mtn_momo", "moov_money", "celtiis_cash", "orange_money", "free_money", "tmoney"].includes(String(row.method_id)))) || Boolean(fedapayKey)))),
    }).filter((method) => method !== "transfer" || manualBankConfigured);
    return {
      methods,
      paymentDetails: {
        qosOperators,
        kkiapayAvailable,
        kkiapayPublicKey: kkiapayAvailable ? process.env["KKIAPAY_PUBLIC_KEY"] : null,
        kkiapaySandbox: process.env["KKIAPAY_ENV"] !== "live",
        mobileMoney: manualMobileMoneyConfigured ? {
          operator: String(settings.direct_mobile_money_operator ?? ""),
          phone: String(settings.direct_mobile_money_phone ?? ""),
          holder: String(settings.direct_mobile_money_holder ?? ""),
        } : null,
        bank: manualBankConfigured ? {
          name: String(settings.direct_bank_name ?? ""),
          account: String(settings.direct_bank_account ?? ""),
          holder: String(settings.direct_bank_holder ?? ""),
        } : null,
      },
    };
  });

export const startOrderCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => CheckoutInput.parse(d))
  .handler(async ({ data }) => {
    if (data.website?.trim()) throw new Error("Impossible de valider cette commande.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    // Vérifier la configuration AVANT de créer une commande ou d'incrémenter les statistiques client.
    const { data: tenant, error: tenantError } = await db
      .from("tenants")
      .select("id, name, slug, currency, plan_code, settings")
      .eq("slug", data.slug.toLowerCase())
      .eq("status", "active")
      .maybeSingle();

    if (tenantError || !tenant) throw new Error("Entreprise introuvable ou inactive.");

    await guardPublicSubmission({
      tenantId: tenant.id, action: "checkout", ipLimit: 6, tenantLimit: 25,
      windowSeconds: 600, honeypot: data.website,
    });

    const s = (tenant.settings ?? {}) as Record<string, any>;
    const collectionMode = (s.payment_collection_mode as "platform" | "direct") ?? "platform";
    const configuredMethods = Array.isArray(s.payment_methods) ? s.payment_methods : [];
    const allowedMethods = configuredMethods.filter((m: unknown): m is string =>
      typeof m === "string" && ["cash", "mobile_money", "card", "transfer"].includes(m)
    );

    if (!allowedMethods.includes(data.paymentMethod)) {
      throw new Error("Ce moyen de paiement n'est pas activé par l'établissement. Actualisez la page et choisissez un moyen disponible.");
    }
    const manualMobileMoneyConfigured = collectionMode === "direct"
      && typeof s.direct_mobile_money_phone === "string"
      && s.direct_mobile_money_phone.trim().length >= 6;
    const tenantCountry = String(s.country_code ?? s.country ?? "");
    const [qosProviderResult, qosMerchantResult, qosAccountResult, qosCoverageResult, qosMethodsResult] = await Promise.all([
      db.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "qospay").maybeSingle(),
      db.from("merchant_payment_settings").select("enabled,collection_mode").eq("tenant_id", tenant.id).maybeSingle(),
      db.from("merchant_payment_accounts").select("account_status").eq("tenant_id", tenant.id).eq("provider_id", "qospay").maybeSingle(),
      db.from("payment_countries").select("id").eq("provider_id", "qospay")
        .eq("merchant_country", tenantCountryCode(s)).eq("payer_country", tenantCountryCode(s))
        .eq("currency", String(tenant.currency ?? "").toUpperCase())
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true).limit(1),
      db.from("provider_payment_methods").select("method_id").eq("provider_id", "qospay")
        .eq("country_code", tenantCountryCode(s)).eq("currency", String(tenant.currency ?? "").toUpperCase())
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true),
    ]);
    const qosAuthorized = Boolean(collectionMode === "platform" && qosProviderResult.data?.enabled
      && qosProviderResult.data.environment === "live"
      && qosProviderResult.data.account_status === "active"
      && qosProviderResult.data.api_status === "connected"
      && !qosProviderResult.data.maintenance
      && qosMerchantResult.data?.enabled === true
      && qosMerchantResult.data.collection_mode === "platform_authorized"
      && qosAccountResult.data?.account_status === "active"
      && (qosCoverageResult.data?.length ?? 0) > 0
      && (qosMethodsResult.data?.length ?? 0) > 0
      && tenantCountry);
    let qosOperator: { operatorId: string; description: string; countryCode: string; currencyCode: string } | null = null;
    let qosMsisdn: string | null = null;
    if (data.paymentMethod === "mobile_money" && qosAuthorized && String(tenant.currency ?? "").toUpperCase() === "XOF") {
      if (!data.operatorId) throw new Error("Veuillez sélectionner votre opérateur Mobile Money.");
      const qos = await import("@/lib/qospay.server");
      qosOperator = await qos.resolveQosPayCollectionOperator(tenantCountry, data.operatorId);
      const confirmedMethodIds = new Set((qosMethodsResult.data ?? []).map((row) => String(row.method_id)));
      const selectedMethodId = qosOperator ? qosOperatorMethodId(qosOperator.operatorId, qosOperator.description) : null;
      if (!qosOperator || !selectedMethodId || !confirmedMethodIds.has(selectedMethodId)) {
        throw new Error("L'opérateur sélectionné n'est pas confirmé pour ce pays.");
      }
      try {
        qosMsisdn = qos.normalizeQosPayMsisdn(data.phone, tenantCountry);
      } catch {
        throw new Error("Le numéro de téléphone ne correspond pas au pays sélectionné.");
      }
    }
    const normalizedCountry = tenantCountry.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/gi, "").toUpperCase();
    const isBeninCountry = normalizedCountry === "BJ" || normalizedCountry === "BENIN";
    const kkiapayPublicKey = process.env["KKIAPAY_PUBLIC_KEY"]?.trim();
    const kkiapayPrivateKey = process.env["KKIAPAY_PRIVATE_KEY"]?.trim();
    const kkiapaySecret = process.env["KKIAPAY_SECRET"]?.trim();
    const kkiapayCoverageCountry = tenantCountryCode(s);
    const [kkiapayProviderResult, kkiapayAccountResult, kkiapayCoverageResult, kkiapayMethodsResult] = await Promise.all([
      db.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "kkiapay").maybeSingle(),
      db.from("merchant_payment_accounts").select("account_status").eq("tenant_id", tenant.id).eq("provider_id", "kkiapay").maybeSingle(),
      db.from("payment_countries").select("id").eq("provider_id", "kkiapay")
        .eq("merchant_country", kkiapayCoverageCountry).eq("payer_country", kkiapayCoverageCountry)
        .eq("currency", String(tenant.currency ?? "").toUpperCase())
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true).limit(1),
      db.from("provider_payment_methods").select("method_id").eq("provider_id", "kkiapay")
        .eq("country_code", kkiapayCoverageCountry).eq("currency", String(tenant.currency ?? "").toUpperCase())
        .in("method_id", ["mtn_momo", "moov_money", "celtiis_cash", "orange_money", "free_money", "tmoney", "visa", "mastercard"])
        .eq("coverage_status", "merchant_confirmed").eq("enabled", true),
    ]);
    const kkiapayAuthorized = Boolean(collectionMode === "platform" && kkiapayPublicKey && kkiapayPrivateKey && kkiapaySecret && process.env["KKIAPAY_WEBHOOK_SECRET"] && process.env["KKIAPAY_ENV"] === "live"
      && kkiapayProviderResult.data?.enabled && kkiapayProviderResult.data.environment === "live"
      && kkiapayProviderResult.data.account_status === "active" && kkiapayProviderResult.data.api_status === "connected"
      && !kkiapayProviderResult.data.maintenance && qosMerchantResult.data?.enabled === true
      && qosMerchantResult.data.collection_mode === "platform_authorized"
      && kkiapayAccountResult.data?.account_status === "active" && (kkiapayCoverageResult.data?.length ?? 0) > 0
      && (kkiapayMethodsResult.data?.length ?? 0) > 0);
    const confirmedKkiapayMethodIds = new Set((kkiapayMethodsResult.data ?? []).map((row) => String(row.method_id)));
    const kkiapayMobileMoneyAuthorized = kkiapayAuthorized
      && ["mtn_momo", "moov_money", "celtiis_cash", "orange_money", "free_money", "tmoney"].some((method) => confirmedKkiapayMethodIds.has(method));
    const kkiapayCardAuthorized = kkiapayAuthorized
      && (confirmedKkiapayMethodIds.has("visa") || confirmedKkiapayMethodIds.has("mastercard"));
    const manualBankConfigured = collectionMode === "direct"
      && typeof s.direct_bank_account === "string"
      && s.direct_bank_account.trim().length >= 4;
    if (data.paymentMethod === "transfer" && !manualBankConfigured) {
      throw new Error("Les coordonnées bancaires de cet établissement ne sont pas configurées.");
    }
    const { visibleMethods } = await import("@/lib/payment-visibility.server");
    const visibility = await visibleMethods();

    const [{ data: paymentSecrets }, { data: fedapayProvider }] = await Promise.all([
      db.from("tenant_payment_secrets")
        .select("fedapay_secret_key")
        .eq("tenant_id", tenant.id)
        .maybeSingle(),
      db.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance")
        .eq("id", "fedapay").maybeSingle(),
    ]);
    const fedapayReady = Boolean(fedapayProvider?.enabled && fedapayProvider.environment === "live" && process.env["FEDAPAY_ENV"] === "live"
      && fedapayProvider.account_status === "active" && fedapayProvider.api_status === "connected"
      && !fedapayProvider.maintenance);
    const fedapayKey = isBeninCountry ? undefined : collectionMode === "platform"
      ? (fedapayReady ? process.env["FEDAPAY_SECRET_KEY"] : undefined)
      : paymentSecrets?.fedapay_secret_key;
    const manualMobileMoney = manualMobileMoneyConfigured && !fedapayKey;
    if (data.paymentMethod === "mobile_money" && isBeninCountry && !qosOperator && !kkiapayMobileMoneyAuthorized && !manualMobileMoney) {
      throw new Error("Aucun compte QOSPAY ou KKiaPay marchand autorisé n'est configuré pour cet établissement au Bénin.");
    }

    if (data.paymentMethod === "card" || (data.paymentMethod === "mobile_money" && !manualMobileMoney)) {
      const { data: features, error: featureError } = await db.rpc("tenant_features", { _tenant: tenant.id });
      if (featureError || (features as Record<string, unknown> | null)?.["online_payments"] !== true) {
        throw new Error("plan_requires_online_payments");
      }
    }
    if (data.paymentMethod === "card" && collectionMode === "platform" && !visibility.card) {
      throw new Error("Le paiement par carte est temporairement indisponible. Choisissez un autre moyen.");
    }
    if (data.paymentMethod === "mobile_money" && !manualMobileMoney && collectionMode === "platform" && !visibility.mobile_money) {
      throw new Error("Le paiement Mobile Money est temporairement indisponible. Choisissez un autre moyen.");
    }

    if (data.paymentMethod === "mobile_money" && fedapayKey && String(tenant.currency ?? "XOF").toUpperCase() !== "XOF") {
      throw new Error("FedaPay Mobile Money accepte actuellement les commandes en XOF. Choisissez la carte bancaire ou un paiement hors ligne pour cette devise.");
    }
    if (data.paymentMethod === "mobile_money" && !fedapayKey && !manualMobileMoney) {
      throw new Error("Le paiement Mobile Money n'est pas configuré pour cet établissement. Choisissez un autre moyen de paiement.");
    }
    if (data.paymentMethod === "card" && !kkiapayCardAuthorized) {
      throw new Error("Le paiement par carte KKiaPay n'est pas activé pour ce pays et ce compte marchand.");
    }

    // Si le client a saisi une adresse sans partager le GPS, tenter une géolocalisation
    // serveur pour que le livreur et le client disposent quand même d'une destination cartographique.
    let deliveryLat = data.lat ?? null;
    let deliveryLng = data.lng ?? null;
    if (data.type === "delivery" && (deliveryLat == null || deliveryLng == null) && data.address.trim()) {
      try {
        const settings = (tenant.settings ?? {}) as Record<string, unknown>;
        const addressQuery = [data.address, settings["city"], settings["country"]]
          .filter((part) => typeof part === "string" && part.trim())
          .join(", ");
        const geoUrl = new URL("https://nominatim.openstreetmap.org/search");
        geoUrl.searchParams.set("format", "jsonv2");
        geoUrl.searchParams.set("limit", "1");
        geoUrl.searchParams.set("q", addressQuery);
        const geoResponse = await fetch(geoUrl, {
          headers: { "Accept-Language": "fr", "User-Agent": "ElooGo delivery routing (https://eloogo.app)" },
          signal: AbortSignal.timeout(2500),
        });
        if (geoResponse.ok) {
          const results = await geoResponse.json() as { lat?: string; lon?: string }[];
          const candidate = results[0];
          const lat = Number(candidate?.lat);
          const lng = Number(candidate?.lon);
          if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            deliveryLat = lat;
            deliveryLng = lng;
          }
        }
      } catch (error) {
        // Une indisponibilité du géocodeur ne doit pas empêcher la commande.
        console.warn("Adresse de livraison non géocodée ; le livreur pourra utiliser Google Maps :", error);
      }
    }

    // Créer la commande seulement après validation des méthodes et des passerelles.
    const { data: placed, error: placeErr } = await db.rpc("place_order", {
      p_slug: data.slug,
      p_type: data.type,
      p_name: data.name,
      p_phone: data.phone,
      p_email: data.email || "",
      p_address: data.type === "delivery" ? data.address : "",
      p_lat: deliveryLat as number,
      p_lng: deliveryLng as number,
      p_zone: (data.type === "delivery" ? data.zone ?? null : null) as string,
      p_table: data.type === "dine_in" ? data.table : "",
      p_notes: data.notes,
      p_items: data.items,
      p_promo: data.promo,
      p_payment_method: data.paymentMethod,
      p_source: "online",
    });

    if (placeErr || !placed) {
      console.error("place_order error:", placeErr);
      throw new Error(placeErr?.message || "Impossible d'enregistrer la commande");
    }

    const { order_id, number, tracking_token, total } = placed as {
      order_id: string;
      number: number;
      tracking_token: string;
      total: number;
    };

    // Les paramètres validés ci-dessus sont réutilisés pour calculer les commissions.

    // Une commission ne peut être retenue que si ElooGo encaisse réellement le paiement en ligne.
    // Les espèces et virements sont encaissés par l’établissement, même si le site utilise la plateforme.
    const planCommission: Record<string, number> = { essentiel: 0, pro: 1.5, business: 0 };
    const usesPlatformCollection = collectionMode === "platform" && ["mobile_money", "card"].includes(data.paymentMethod);
    const commissionRate = usesPlatformCollection ? (planCommission[tenant.plan_code] ?? 0) : 0;
    const currencyCode = String(tenant.currency ?? "XOF").toUpperCase();
    const decimalPlaces = ["XOF", "XAF", "JPY", "KRW"].includes(currencyCode) ? 0 : 2;
    const moneyFactor = 10 ** decimalPlaces;
    const commissionAmount = collectionMode === "platform"
      ? Math.round(((total * commissionRate) / 100) * moneyFactor) / moneyFactor
      : 0;
    const netAmount = Math.max(0, Math.round((total - commissionAmount) * moneyFactor) / moneyFactor);

    // Mise à jour de la commande avec le mode et les montants
    const { error: paymentConfigError } = await db
      .from("orders")
      .update({
        payment_method: data.paymentMethod,
        payment_mode: usesPlatformCollection ? "platform" : "direct",
        payment_flow: data.paymentMethod === "cash" ? "cash"
          : data.paymentMethod === "transfer" || (data.paymentMethod === "mobile_money" && manualMobileMoney) ? "manual"
          : "online",
        payment_status: "unpaid",
        commission_rate: commissionRate,
        commission_amount: commissionAmount,
        net_amount: netAmount,
      })
      .eq("id", order_id);

    if (paymentConfigError) {
      console.error("Impossible d'enregistrer la configuration de paiement de la commande :", paymentConfigError);
      await db.from("orders").delete().eq("id", order_id).eq("payment_status", "unpaid");
      throw new Error("Impossible de préparer le paiement de cette commande. Veuillez réessayer.");
    }

    // CAS 1 : ESPÈCES, COMPTOIR OU PAIEMENT À LA LIVRAISON -> VALIDATION IMMÉDIATE
    if (data.paymentMethod === "cash" || data.paymentMethod === "transfer" || (data.paymentMethod === "mobile_money" && manualMobileMoney)) {
      return { status: "ok" as const, token: tracking_token, number };
    }

    const originUrl = trustedAppOrigin();
    // En cas d'annulation ou d'échec en ligne, on redirige vers le site public avec le paramètre d'annulation
    const cancelUrl = `${originUrl}/s/${encodeURIComponent(data.slug)}?payment_cancelled=1&provider=kkiapay&order_id=${encodeURIComponent(order_id)}&tracking_token=${encodeURIComponent(tracking_token)}`;
    // FedaPay renvoie ici l'ID et le statut réel de la transaction (approved/canceled/declined).
    const fedapayReturnUrl = `${originUrl}/s/${encodeURIComponent(data.slug)}?provider=fedapay&order_id=${encodeURIComponent(order_id)}&tracking_token=${encodeURIComponent(tracking_token)}`;
    const successUrl = `${originUrl}/track/${encodeURIComponent(tracking_token)}?payment_pending=1`;

    if (data.paymentMethod === "card" && kkiapayCardAuthorized) {
      const { error: refError } = await db.from("orders").update({
        payment_mode: "platform",
        payment_flow: "online",
        payment_reference: "kkiapay:" + order_id,
        payment_status: "pending",
        updated_at: new Date().toISOString(),
      }).eq("id", order_id).neq("payment_status", "paid");
      if (refError) throw new Error("Impossible de préparer la transaction carte KKiaPay.");
      return {
        status: "kkiapay_widget" as const,
        order_id,
        token: tracking_token,
        amount: Math.round(total),
        currency: String(tenant.currency ?? "XOF").toUpperCase(),
        publicKey: kkiapayPublicKey!,
        sandbox: false,
        country: kkiapayCoverageCountry,
        phone: data.phone,
        name: data.name,
        email: data.email || undefined,
      };
    }

    if (data.paymentMethod === "mobile_money" && !qosOperator && kkiapayMobileMoneyAuthorized && (isBeninCountry || !fedapayKey)) {
      const { error: refError } = await db.from("orders").update({
        payment_mode: "platform",
        payment_flow: "online",
        payment_reference: "kkiapay:" + order_id,
        payment_status: "pending",
        updated_at: new Date().toISOString(),
      }).eq("id", order_id).neq("payment_status", "paid");
      if (refError) throw new Error("Impossible de préparer la transaction KKiaPay.");
      return {
        status: "kkiapay_widget" as const,
        order_id,
        token: tracking_token,
        amount: Math.round(total),
        currency: String(tenant.currency ?? "XOF").toUpperCase(),
        publicKey: kkiapayPublicKey!,
        sandbox: process.env["KKIAPAY_ENV"] !== "live",
        country: kkiapayCoverageCountry,
        phone: data.phone,
        name: data.name,
        email: data.email || undefined,
      };
    }

    // QOSPAY Merchant API — collecte uniquement si l'établissement a explicitement
    // autorisé le mode plateforme et possède un compte marchand actif.
    if (data.paymentMethod === "mobile_money" && qosOperator) {
      const qos = await import("@/lib/qospay.server");
      const transRef = qos.createQosPayTransactionReference();
      const { error: refError } = await db.from("orders").update({
        payment_mode: "platform",
        payment_flow: "online",
        payment_reference: transRef,
        payment_status: "pending",
        updated_at: new Date().toISOString(),
      }).eq("id", order_id).neq("payment_status", "paid");
      if (refError) throw new Error("Impossible d'associer la référence QOSPAY à la commande.");
      const msisdn = qosMsisdn;
      if (!msisdn) throw new Error("Numéro Mobile Money QOSPAY invalide.");
      const nameParts = data.name.trim().split(/\s+/);
      try {
        const result = await qos.requestQosPayCollection({
          amount: String(Math.round(total)),
          transRef,
          msisdn,
          operatorId: qosOperator.operatorId,
          countryCode: qosOperator.countryCode,
          currencyCode: qosOperator.currencyCode,
          firstName: nameParts[0] || "Client",
          lastName: nameParts.slice(1).join(" ") || "Client",
          customerEmail: data.email || undefined,
        });
        const continuationUrl = qos.getQosPayContinuationUrl(result);
        return {
          status: "redirect" as const,
          url: continuationUrl || originUrl + "/track/" + encodeURIComponent(tracking_token) + "?payment_pending=1",
          token: tracking_token,
          order_id,
        };
      } catch (error) {
        const httpStatus = error && typeof error === "object" && "httpStatus" in error
          ? Number((error as { httpStatus?: unknown }).httpStatus) : 0;
        const responseCode = error && typeof error === "object" && "responseCode" in error
          ? String((error as { responseCode?: unknown }).responseCode ?? "") : "";
        const definitelyRejected = responseCode === "PERSISTENCE_FAILED"
          || (httpStatus >= 400 && httpStatus < 500 && ![408, 429].includes(httpStatus));
        if (definitelyRejected) {
          console.error("QOSPAY order collection was rejected before payment", {
            orderId: order_id, transRef, httpStatus: httpStatus || null, responseCode: responseCode || null,
          });
          // Safe failover is allowed only for a definitive pre-debit rejection.
          // Pending, timeout and 5xx outcomes remain pending to prevent a second debit.
          if (kkiapayMobileMoneyAuthorized && (isBeninCountry || !fedapayKey)) {
            const { error: fallbackError } = await db.from("orders").update({
              payment_mode: "platform",
              payment_flow: "online",
              payment_reference: "kkiapay:" + order_id,
              payment_status: "pending",
              updated_at: new Date().toISOString(),
            }).eq("id", order_id).eq("payment_reference", transRef).neq("payment_status", "paid");
            if (fallbackError) throw new Error("Impossible de préparer le repli KKiaPay après le refus QOSPAY.");
            return {
              status: "kkiapay_widget" as const,
              order_id,
              token: tracking_token,
              amount: Math.round(total),
              currency: String(tenant.currency ?? "XOF").toUpperCase(),
              publicKey: kkiapayPublicKey!,
              sandbox: process.env["KKIAPAY_ENV"] !== "live",
              country: kkiapayCoverageCountry,
              phone: data.phone,
              name: data.name,
              email: data.email || undefined,
            };
          }
          await db.from("orders").update({
            payment_status: "failed",
            updated_at: new Date().toISOString(),
          }).eq("id", order_id).eq("payment_reference", transRef).neq("payment_status", "paid");
          return {
            status: "redirect" as const,
            url: originUrl + "/track/" + encodeURIComponent(tracking_token) + "?payment_interrupted=1",
            token: tracking_token,
            order_id,
          };
        }
        // A timeout or server-side 5xx after a financial POST is ambiguous:
        // keep the order pending and let webhook/status reconciliation decide.
        console.error("QOSPAY order collection requires reconciliation", {
          orderId: order_id,
          transRef,
          errorName: error instanceof Error ? error.name : "unknown",
        });
        return {
          status: "redirect" as const,
          url: originUrl + "/track/" + encodeURIComponent(tracking_token) + "?payment_pending=1",
          token: tracking_token,
          order_id,
        };
      }
    }

    // CAS 2 : PAIEMENT EN LIGNE MOBILE MONEY (FedaPay)
    if (data.paymentMethod === "mobile_money") {
      const key = fedapayKey;

      if (!key) {
        console.warn("FedaPay key not configured for mode:", collectionMode);
        await db.from("orders").delete().eq("id", order_id);
        throw new Error("Passerelle Mobile Money non configurée sur la plateforme. Utilisez le paiement en espèces.");
      }

      const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
      const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

      const nameParts = data.name.trim().split(/\s+/);
      const firstName = nameParts[0] || "Client";
      const lastName = nameParts.slice(1).join(" ") || "Client";

      const customerObj: Record<string, string> = {
        firstname: firstName,
        lastname: lastName,
      };

      if (data.email && data.email.includes("@")) {
        customerObj.email = data.email.trim();
      }

      const txPayload = {
        description: `Commande #${number} — ${tenant.name}`.slice(0, 100),
        amount: Math.round(total),
        currency: { iso: "XOF" },
        callback_url: fedapayReturnUrl,
        customer: customerObj,
        custom_metadata: {
          type: "order",
          order_id,
          tenant_id: tenant.id,
          token: tracking_token,
          payment_mode: collectionMode,
          cancel_url: cancelUrl,
        },
      };

      try {
        const res = await fetch(`${base}/v1/transactions`, {
          method: "POST",
          headers,
          body: JSON.stringify(txPayload),
        });

        const txJson = (await res.json().catch(() => ({}))) as Record<string, any>;
        const tid = txJson["v1/transaction"]?.id ?? txJson["transaction"]?.id ?? txJson["id"];

        if (!res.ok || !tid) {
          console.error("FedaPay transaction error details:", txJson);
          await db.from("orders").delete().eq("id", order_id);
          const errorMsg = txJson.message || txJson.errors?.[0] || "Erreur de connexion avec l'opérateur Mobile Money";
          throw new Error(errorMsg);
        }

        const tokRes = await fetch(`${base}/v1/transactions/${tid}/token`, { method: "POST", headers, signal: AbortSignal.timeout(15000) });
        const tokJson = (await tokRes.json().catch(() => ({}))) as {
          url?: string;
          token?: string | { url?: string; token?: string };
          "v1/token"?: { url?: string; token?: string };
          data?: { url?: string; token?: { url?: string } };
        };
        const tokenObject = tokJson["v1/token"] ?? (typeof tokJson.token === "object" ? tokJson.token : undefined) ?? tokJson.data?.token;
        const tokenValue = typeof tokJson.token === "string" ? tokJson.token : tokenObject?.token;
        const checkoutUrl = tokJson.url ?? tokenObject?.url ?? tokJson.data?.url
          ?? (tokenValue ? `${base.replace("api", "process")}/${tokenValue}` : null);

        if (!tokRes.ok || !checkoutUrl || !/^https:\/\//i.test(checkoutUrl)) {
          await db.from("orders").delete().eq("id", order_id);
          throw new Error("Lien de paiement Mobile Money indisponible.");
        }

        const { error: referenceError } = await db
          .from("orders")
          .update({ payment_reference: String(tid), payment_status: "pending", updated_at: new Date().toISOString() })
          .eq("id", order_id);
        if (referenceError) {
          await db.from("orders").delete().eq("id", order_id).eq("payment_status", "unpaid");
          throw new Error("Impossible d'associer la transaction FedaPay à la commande.");
        }
        return { status: "redirect" as const, url: checkoutUrl, token: tracking_token, order_id };
      } catch (err: any) {
        await db.from("orders").delete().eq("id", order_id);
        throw err;
      }
    }



    return { status: "ok" as const, token: tracking_token, number };
  });

/** Verify a KKiaPay widget transaction on the server before showing the order as paid. */
export const verifyKkiapayOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    orderId: z.string().uuid(),
    trackingToken: z.string().regex(/^[a-f0-9]{32}$/i),
    transactionId: z.string().trim().min(4).max(120).regex(/^[A-Za-z0-9_-]+$/),
  }).parse(d))
  .handler(async ({ data }) => {
    const { settleKkiapayOrder } = await import("@/lib/kkiapay-order.server");
    const result = await settleKkiapayOrder({
      orderId: data.orderId,
      transactionId: data.transactionId,
      trackingToken: data.trackingToken,
    });
    return { paymentStatus: result };
  });

/**
 * Marque uniquement la tentative de paiement comme échouée. La commande n'est pas
 * annulée : le client peut revenir sur son suivi et démarrer une nouvelle tentative.
 * Le token de suivi est un secret porteur et doit correspondre exactement à la commande.
 */
export const markOrderPaymentFailed = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    orderId: z.string().uuid(),
    trackingToken: z.string().regex(/^[a-f0-9]{32}$/i),
  }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: order, error: lookupError } = await db.from("orders")
      .select("id,payment_status,status,payment_method")
      .eq("id", data.orderId)
      .eq("tracking_token", data.trackingToken)
      .maybeSingle();
    if (lookupError) throw new Error("Impossible de vérifier la commande.");
    if (!order) return { ok: false as const, paymentStatus: "not_found" as const };
    if (order.payment_status === "paid") return { ok: true as const, paymentStatus: "paid" as const };
    if (order.status === "cancelled") return { ok: false as const, paymentStatus: "cancelled" as const };
    if (!["card", "mobile_money"].includes(order.payment_method ?? "")) {
      return { ok: false as const, paymentStatus: order.payment_status ?? "unpaid" };
    }
    const { error } = await db.from("orders").update({
      payment_status: "failed",
      updated_at: new Date().toISOString(),
    }).eq("id", order.id).eq("tracking_token", data.trackingToken).neq("payment_status", "paid");
    if (error) throw new Error("Impossible de mettre à jour le statut de paiement.");
    return { ok: true as const, paymentStatus: "failed" as const };
  });

/**
 * Relance un paiement à partir du lien de suivi. Le serveur recalcule le montant depuis
 * la commande enregistrée, vérifie le mode configuré et ne fait confiance à aucun montant
 * ni statut transmis par le navigateur.
 */
export const resumeOrderPayment = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ trackingToken: z.string().regex(/^[a-f0-9]{32}$/i) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await db.from("orders")
      .select("id,number,tenant_id,customer_id,status,payment_status,payment_method,payment_mode,payment_reference,total,customer_name,customer_phone,tenant:tenants(id,name,slug,currency,settings)")
      .eq("tracking_token", data.trackingToken)
      .maybeSingle();
    if (error || !order) throw new Error("Commande introuvable.");
    if (order.payment_status === "paid") return { status: "paid" as const };
    if (order.status === "cancelled") return { status: "cancelled" as const };
    if (!["failed", "cancelled"].includes(order.payment_status ?? "")) {
      return { status: "unavailable" as const };
    }
    if (!["card", "mobile_money"].includes(order.payment_method ?? "")) return { status: "unavailable" as const };
    const tenant = Array.isArray(order.tenant) ? order.tenant[0] : order.tenant;
    if (!tenant?.id || !tenant.slug) throw new Error("Établissement introuvable.");
    const settings = (tenant.settings ?? {}) as Record<string, unknown>;
    const { data: customer } = order.customer_id
      ? await db.from("customers").select("email").eq("id", order.customer_id).maybeSingle()
      : { data: null };
    const customerEmail = customer?.email ?? "";
    const configured = Array.isArray(settings.payment_methods) ? settings.payment_methods : [];
    if (!configured.includes(order.payment_method)) return { status: "provider_unavailable" as const };
    const collectionMode = (order.payment_mode ?? settings.payment_collection_mode ?? "platform") as "platform" | "direct";
    const { data: secrets } = await db.from("tenant_payment_secrets")
      .select("fedapay_secret_key")
      .eq("tenant_id", tenant.id).maybeSingle();
    const fedapayKey = collectionMode === "platform" ? process.env["FEDAPAY_SECRET_KEY"] : secrets?.fedapay_secret_key;
    const origin = trustedAppOrigin();
    const track = `${origin}/track/${encodeURIComponent(data.trackingToken)}`;
    const cancel = `${origin}/s/${encodeURIComponent(tenant.slug)}?payment_cancelled=1&provider=${order.payment_method === "card" ? "kkiapay" : "fedapay"}&order_id=${encodeURIComponent(order.id)}&tracking_token=${encodeURIComponent(data.trackingToken)}`;

    if (order.payment_method === "card") {
      if (collectionMode !== "platform") return { status: "provider_unavailable" as const };
      const country = tenantCountryCode(settings);
      const [provider, merchantSettings, merchantAccount, coverage, methods] = await Promise.all([
        db.from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "kkiapay").maybeSingle(),
        db.from("merchant_payment_settings").select("enabled,collection_mode").eq("tenant_id", tenant.id).maybeSingle(),
        db.from("merchant_payment_accounts").select("account_status").eq("tenant_id", tenant.id).eq("provider_id", "kkiapay").maybeSingle(),
        db.from("payment_countries").select("id").eq("provider_id", "kkiapay").eq("merchant_country", country).eq("payer_country", country)
          .eq("currency", String(tenant.currency ?? "XOF").toUpperCase()).eq("coverage_status", "merchant_confirmed").eq("enabled", true).limit(1),
        db.from("provider_payment_methods").select("method_id").eq("provider_id", "kkiapay").eq("country_code", country)
          .eq("currency", String(tenant.currency ?? "XOF").toUpperCase()).in("method_id", ["visa", "mastercard"])
          .eq("coverage_status", "merchant_confirmed").eq("enabled", true),
      ]);
      const publicKey = process.env["KKIAPAY_PUBLIC_KEY"]?.trim();
      const ready = Boolean(publicKey && process.env["KKIAPAY_PRIVATE_KEY"] && process.env["KKIAPAY_SECRET"]
        && process.env["KKIAPAY_WEBHOOK_SECRET"] && process.env["KKIAPAY_ENV"] === "live"
        && provider.data?.enabled && provider.data.environment === "live" && provider.data.account_status === "active"
        && provider.data.api_status === "connected" && !provider.data.maintenance
        && merchantSettings.data?.enabled === true && merchantSettings.data.collection_mode === "platform_authorized"
        && merchantAccount.data?.account_status === "active" && (coverage.data?.length ?? 0) > 0
        && (methods.data?.length ?? 0) > 0);
      if (!ready) return { status: "provider_unavailable" as const };
      const { error: saveError } = await db.from("orders").update({
        payment_reference: "kkiapay:" + order.id,
        payment_mode: "platform",
        payment_flow: "online",
        payment_status: "pending",
        updated_at: new Date().toISOString(),
      }).eq("id", order.id).neq("payment_status", "paid");
      if (saveError) throw new Error("Impossible d'enregistrer la nouvelle tentative de paiement.");
      return {
        status: "kkiapay_widget" as const,
        order_id: order.id,
        token: data.trackingToken,
        amount: Math.round(Number(order.total)),
        currency: String(tenant.currency ?? "XOF").toUpperCase(),
        publicKey: publicKey!,
        sandbox: false,
        country,
        phone: String(order.customer_phone ?? ""),
        name: String(order.customer_name ?? "Client"),
        email: customerEmail || undefined,
      };
    }

    if (!fedapayKey) return { status: "provider_unavailable" as const };
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], fedapayKey);
    const names = String(order.customer_name ?? "Client").trim().split(/\s+/);
    const response = await fetch(`${base}/v1/transactions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fedapayKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        description: `Commande #${order.number} — ${tenant.name}`.slice(0, 100),
        amount: Math.round(Number(order.total)),
        currency: { iso: "XOF" },
        callback_url: `${origin}/s/${encodeURIComponent(tenant.slug)}?provider=fedapay&order_id=${encodeURIComponent(order.id)}&tracking_token=${encodeURIComponent(data.trackingToken)}`,
        customer: { firstname: names[0] || "Client", lastname: names.slice(1).join(" ") || "Client", ...(customerEmail ? { email: customerEmail } : {}) },
        custom_metadata: { type: "order", order_id: order.id, tenant_id: tenant.id, token: data.trackingToken, payment_mode: collectionMode, cancel_url: cancel },
      }),
    });
    const payload = await response.json().catch(() => ({})) as Record<string, any>;
    const tid = payload["v1/transaction"]?.id ?? payload.transaction?.id ?? payload.id;
    if (!response.ok || !tid) {
      console.error("FedaPay retry transaction failed:", payload.message ?? payload);
      throw new Error("FedaPay n'a pas pu préparer le paiement. Réessayez dans un instant.");
    }
    const tokenResponse = await fetch(`${base}/v1/transactions/${encodeURIComponent(String(tid))}/token`, {
      method: "POST", headers: { Authorization: `Bearer ${fedapayKey}`, "Content-Type": "application/json" },
    });
    const tokenPayload = await tokenResponse.json().catch(() => ({})) as { url?: string; token?: string };
    const checkoutUrl = tokenPayload.url ?? (tokenPayload.token ? `${base.replace("api", "process")}/${tokenPayload.token}` : null);
    if (!tokenResponse.ok || !checkoutUrl) {
      console.error("FedaPay retry token failed:", tokenPayload);
      throw new Error("Le lien FedaPay n'a pas pu être généré. Réessayez dans un instant.");
    }
    const { error: saveError } = await db.from("orders").update({
      payment_reference: String(tid), payment_status: "pending", updated_at: new Date().toISOString(),
    }).eq("id", order.id).neq("payment_status", "paid");
    if (saveError) throw new Error("Impossible d'enregistrer la nouvelle tentative de paiement.");
    return { status: "redirect" as const, url: checkoutUrl };
  });

/**
 * Vérifie le statut réel de FedaPay côté serveur avant de modifier une commande.
 * Les paramètres de retour navigateur ne sont jamais considérés comme une preuve de paiement.
 */
export const verifyFedaPayReturn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      orderId: z.string().uuid(),
      trackingToken: z.string().min(16).max(200),
      transactionId: z.string().regex(/^\d{1,30}$/),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: order, error: orderError } = await db
      .from("orders")
      .select("id, tenant_id, payment_status, payment_reference")
      .eq("id", data.orderId)
      .eq("tracking_token", data.trackingToken)
      .maybeSingle();

    if (orderError) throw new Error("Impossible de vérifier la commande.");
    if (!order) return { ok: false, paymentStatus: "not_found" as const };
    if (order.payment_status === "paid") return { ok: true, paymentStatus: "paid" as const, providerStatus: "approved" as const };
    if (!order.payment_reference || String(order.payment_reference) !== data.transactionId) {
      throw new Error("La transaction ne correspond pas à cette commande.");
    }

    const [{ data: tenant, error: tenantError }, { data: secrets, error: secretsError }] = await Promise.all([
      db.from("tenants").select("settings").eq("id", order.tenant_id).maybeSingle(),
      db.from("tenant_payment_secrets").select("fedapay_secret_key").eq("tenant_id", order.tenant_id).maybeSingle(),
    ]);
    if (tenantError || !tenant) throw new Error("Entreprise introuvable.");
    if (secretsError) throw new Error("Impossible de lire la configuration du paiement.");

    const settings = (tenant.settings ?? {}) as Record<string, unknown>;
    const collectionMode = settings.payment_collection_mode === "direct" ? "direct" : "platform";
    const key = collectionMode === "platform"
      ? process.env["FEDAPAY_SECRET_KEY"]
      : secrets?.fedapay_secret_key;
    if (!key) throw new Error("Configuration FedaPay indisponible.");

    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
    const response = await fetch(`${base}/v1/transactions/${encodeURIComponent(data.transactionId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    });
    const payload = await response.json().catch(() => ({})) as Record<string, any>;
    if (!response.ok) {
      console.error("FedaPay return verification failed:", response.status, payload);
      throw new Error("FedaPay n'a pas pu confirmer le statut de la transaction. Le statut de commande reste inchangé.");
    }

    const transaction = payload["v1/transaction"] ?? payload.transaction ?? payload;
    const actualId = String(transaction.id ?? "");
    const actualStatus = String(transaction.status ?? "").toLowerCase();
    const metadata = transaction.custom_metadata ?? transaction.metadata ?? {};
    if (actualId !== data.transactionId || String(metadata.order_id ?? "") !== order.id) {
      throw new Error("La transaction FedaPay ne correspond pas à cette commande.");
    }

    if (actualStatus === "approved") {
      // Le webhook reste responsable de marquer le paiement comme payé.
      return { ok: true, paymentStatus: order.payment_status, providerStatus: "approved" as const };
    }

    if (actualStatus === "canceled" || actualStatus === "declined" || actualStatus === "failed") {
      const { data: failed, error: failedError } = await db.from("orders")
        .update({ payment_status: "failed", updated_at: new Date().toISOString() })
        .eq("id", order.id).eq("tracking_token", data.trackingToken).neq("payment_status", "paid")
        .select("payment_status").maybeSingle();
      if (failedError) throw new Error("Impossible de mettre à jour la tentative de paiement.");
      return {
        ok: true,
        paymentStatus: failed?.payment_status ?? order.payment_status,
        providerStatus: actualStatus as "canceled" | "declined" | "failed",
      };
    }

    return { ok: true, paymentStatus: order.payment_status, providerStatus: actualStatus || "pending" };
  });

/**
 * POS order creation is server-authorized so public/authenticated clients cannot call
 * the SECURITY DEFINER place_order RPC directly to bypass checkout policy.
 */
export const createPosOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    slug: z.string().trim().min(1).max(100),
    table: z.string().trim().max(80).optional().default(""),
    items: z.array(ItemSchema).min(1),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", {
      _tenant: data.tenantId, _perm: "orders.manage",
    });
    if (!allowed) throw new Error("forbidden");

    const { data: tenant, error: tenantError } = await db.from("tenants")
      .select("id,slug,sector,status")
      .eq("id", data.tenantId)
      .maybeSingle();
    if (tenantError || !tenant || tenant.slug !== data.slug || tenant.status !== "active" || tenant.sector !== "restaurant") {
      throw new Error("L'espace restaurant est introuvable ou indisponible.");
    }
    const { data: shift, error: shiftError } = await db.from("restaurant_cash_shifts")
      .select("id")
      .eq("tenant_id", data.tenantId)
      .eq("status", "open")
      .maybeSingle();
    if (shiftError || !shift) throw new Error("Ouvrez une session de caisse avant de créer une commande en salle.");

    const table = data.table;
    const { data: created, error } = await db.rpc("place_order", {
      p_slug: tenant.slug,
      p_type: "dine_in",
      p_name: table ? `Table ${table}` : "Salle",
      p_phone: `table-${table || "salle"}`,
      p_email: "",
      p_address: "",
      p_lat: null,
      p_lng: null,
      p_zone: null,
      p_table: table,
      p_notes: "",
      p_items: data.items,
      p_promo: "",
      p_payment_method: "cash",
      p_source: "pos",
    });
    if (error || !created) {
      console.error("POS order creation failed:", error);
      throw new Error(error?.message || "Impossible de créer la commande en salle.");
    }
    return created as { order_id: string; number: number; tracking_token: string; total: number };
  });

/**
 * Confirmation manuelle d'un règlement hors ligne (espèces/virement) par un membre
 * autorisé de l'établissement. Les paiements carte/Mobile Money ne passent jamais ici.
 */
export const confirmManualOrderPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    orderId: z.string().uuid(),
    reference: z.string().trim().max(160).optional().default(""),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", {
      _tenant: data.tenantId, _perm: "orders.manage",
    });
    if (!allowed) throw new Error("forbidden");
    const { data: order, error: lookupError } = await db.from("orders")
      .select("id,tenant_id,status,payment_status,payment_method,payment_flow")
      .eq("id", data.orderId).eq("tenant_id", data.tenantId).maybeSingle();
    if (lookupError || !order) throw new Error("Commande introuvable.");
    if (order.status === "cancelled") throw new Error("Une commande annulée ne peut pas être encaissée.");
    if (order.payment_status === "paid") return { ok: true as const, alreadyPaid: true as const };
    const flow = order.payment_flow ?? (order.payment_method === "cash" ? "cash" : order.payment_method === "transfer" ? "manual" : "online");
    if (!["cash", "manual"].includes(flow)) {
      throw new Error("Un paiement en ligne doit être confirmé par sa passerelle, pas manuellement.");
    }
    const { data: updated, error } = await db.from("orders").update({
      payment_status: "paid",
      payment_reference: data.reference || `manual_${order.id}`,
      updated_at: new Date().toISOString(),
    }).eq("id", order.id).eq("tenant_id", data.tenantId)
      .in("payment_status", ["unpaid", "pending", "failed", "cancelled"])
      .in("payment_flow", ["cash", "manual"])
      .neq("status", "cancelled")
      .select("id").maybeSingle();
    if (error) throw new Error("Impossible d'enregistrer le règlement.");
    if (!updated) throw new Error("Le statut de la commande a changé. Actualisez la page.");
    return { ok: true as const, alreadyPaid: false as const };
  });

/**
 * Encaissement POS exécuté côté serveur. Les montants, l'appartenance et les droits
 * sont relus en base ; une requête navigateur ne peut pas transformer une commande web
 * payée en espèces ni marquer arbitrairement une transaction en ligne comme réglée.
 */
export const recordPosPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    orderId: z.string().uuid(),
    paymentMethod: z.enum(["cash", "mobile_money", "card", "transfer"]),
    paymentReference: z.string().trim().max(160).optional().default(""),
    cashReceived: z.number().finite().min(0).optional().default(0),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", {
      _tenant: data.tenantId, _perm: "orders.manage",
    });
    if (!allowed) throw new Error("forbidden");
    const { data: order, error: lookupError } = await db.from("orders")
      .select("id,tenant_id,number,total,status,payment_status,payment_method,payment_reference,source,customer_phone")
      .eq("id", data.orderId).eq("tenant_id", data.tenantId).maybeSingle();
    if (lookupError || !order) throw new Error("Commande introuvable.");
    if (order.status === "cancelled") throw new Error("Une commande annulée ne peut pas être encaissée.");
    if (order.payment_status === "paid") throw new Error("Cette commande est déjà réglée.");
    if (!["pos", null, undefined].includes(order.source) && !String(order.customer_phone ?? "").startsWith("table-")) {
      throw new Error("Seules les commandes créées au comptoir peuvent être encaissées depuis le POS.");
    }
    if (["card", "mobile_money"].includes(order.payment_method ?? "")) {
      throw new Error("Une commande web avec paiement en ligne doit être confirmée par le prestataire.");
    }
    if (data.paymentMethod === "cash" && data.cashReceived < Number(order.total)) {
      throw new Error("Le montant reçu doit couvrir le total de la commande.");
    }
    const { error: updateError } = await db.from("orders").update({
      payment_method: data.paymentMethod,
      payment_status: "paid",
      payment_mode: "direct",
      payment_reference: data.paymentReference || null,
      source: "pos",
      updated_at: new Date().toISOString(),
    }).eq("id", order.id).eq("tenant_id", data.tenantId).neq("payment_status", "paid");
    if (updateError) {
      console.error("POS payment update failed:", updateError);
      throw new Error(updateError.message === "restaurant_cash_shift_required"
        ? "Ouvrez une session de caisse avant d'encaisser."
        : "L'encaissement n'a pas pu être enregistré.");
    }
    return { ok: true as const };
  });

/**
 * Nettoyage immédiat d'une commande annulée lors du checkout en ligne
 */
export const cancelPendingOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ orderId: z.string().uuid(), trackingToken: z.string().min(16).max(200) }).parse(d)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    // L'annulation est atomique en base : un webhook de paiement concurrent ne doit
    // ni laisser une commande active ni produire un reçu payé à tort.
    const { data: result, error } = await db.rpc("cancel_pending_restaurant_order", {
      p_order: data.orderId,
      p_tracking_token: data.trackingToken,
    });
    if (error) {
      console.error("Échec d'annulation de commande en attente :", error);
      throw new Error("Impossible de vérifier ou d'annuler le paiement en attente.");
    }
    const normalized = (result ?? {}) as { ok?: boolean; paymentStatus?: string };
    return {
      ok: normalized.ok === true,
      paymentStatus: normalized.paymentStatus ?? "not_found",
    };
  });

/**
 * Localise une commande de livraison existante dont l'adresse n'a pas de coordonnées
 * (commandes créées avant l'activation du géocodage au checkout). Le token de suivi
 * est requis et seules les coordonnées calculées à partir de l'adresse enregistrée sont écrites.
 */
export const resolveOrderDestination = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      orderId: z.string().uuid(),
      trackingToken: z.string().min(16).max(200),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: order, error: orderError } = await db
      .from("orders")
      .select("id, tenant_id, type, delivery_address, dest_lat, dest_lng")
      .eq("id", data.orderId)
      .eq("tracking_token", data.trackingToken)
      .maybeSingle();

    if (orderError) throw new Error("Impossible de vérifier la destination de livraison.");
    if (!order || order.type !== "delivery") return { ok: false as const };
    if (order.dest_lat != null && order.dest_lng != null) {
      return { ok: true as const, lat: order.dest_lat, lng: order.dest_lng };
    }
    if (!order.delivery_address?.trim()) return { ok: false as const };

    const { data: tenant, error: tenantError } = await db
      .from("tenants")
      .select("settings")
      .eq("id", order.tenant_id)
      .maybeSingle();
    if (tenantError) throw new Error("Impossible de lire les informations de localisation.");

    const settings = (tenant?.settings ?? {}) as Record<string, unknown>;
    const query = [order.delivery_address, settings["city"], settings["country"]]
      .filter((part) => typeof part === "string" && part.trim())
      .join(", ");
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", "1");
      url.searchParams.set("q", query);
      const response = await fetch(url, {
        headers: { "Accept-Language": "fr", "User-Agent": "ElooGo delivery routing (https://eloogo.app)" },
        signal: AbortSignal.timeout(2500),
      });
      if (!response.ok) return { ok: false as const };
      const results = await response.json() as { lat?: string; lon?: string }[];
      const candidate = results[0];
      const lat = Number(candidate?.lat);
      const lng = Number(candidate?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return { ok: false as const };
      }

      const { data: updated, error: updateError } = await db
        .from("orders")
        .update({ dest_lat: lat, dest_lng: lng, updated_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("tracking_token", data.trackingToken)
        .or("dest_lat.is.null,dest_lng.is.null")
        .select("dest_lat, dest_lng")
        .maybeSingle();
      if (updateError) throw new Error("Impossible d'enregistrer les coordonnées de livraison.");
      return {
        ok: true as const,
        lat: updated?.dest_lat ?? lat,
        lng: updated?.dest_lng ?? lng,
      };
    } catch (error) {
      console.warn("Destination de livraison non géocodée :", error);
      return { ok: false as const };
    }
  });


const OrderPushInput = z.object({
  trackingToken: z.string().regex(/^[a-f0-9]{32}$/),
  subscription: z.object({
    endpoint: z.string().url().max(2048),
    keys: z.object({ p256dh: z.string().min(16).max(256), auth: z.string().min(8).max(256) }),
  }).passthrough(),
});
const OrderPushEndpointInput = z.object({
  trackingToken: z.string().regex(/^[a-f0-9]{32}$/),
  endpoint: z.string().url().max(2048),
});

function isTrustedPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return host === "fcm.googleapis.com"
      || host === "updates.push.services.mozilla.com"
      || host === "push.services.mozilla.com"
      || host === "web.push.apple.com"
      || host.endsWith(".notify.windows.com");
  } catch {
    return false;
  }
}

/** Public order tracking token is a bearer credential; it is verified on the server before linking a device. */
export const subscribeOrderPush = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => OrderPushInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (data.subscription.endpoint !== data.subscription.endpoint.trim() || !isTrustedPushEndpoint(data.subscription.endpoint)) {
      throw new Error("Fournisseur de notifications non reconnu.");
    }
    const { data: order, error } = await db.from("orders")
      .select("id,tenant_id,status").eq("tracking_token", data.trackingToken).maybeSingle();
    if (error || !order) throw new Error("Lien de suivi invalide.");
    if (["delivered", "completed", "cancelled"].includes(order.status)) {
      throw new Error("Cette commande est terminée ; les notifications de suivi ne sont plus nécessaires.");
    }
    const { data: existing, error: listError } = await db.from("order_push_subscriptions")
      .select("id,endpoint").eq("order_id", order.id);
    if (listError) throw new Error("Impossible de vérifier les appareils déjà inscrits.");
    if ((existing || []).length >= 5 && !(existing || []).some((item: { endpoint: string }) => item.endpoint === data.subscription.endpoint)) {
      throw new Error("Le nombre maximum d'appareils pour cette commande est atteint.");
    }
    const { error: saveError } = await db.from("order_push_subscriptions").upsert({
      tenant_id: order.tenant_id,
      order_id: order.id,
      endpoint: data.subscription.endpoint,
      subscription: data.subscription,
    }, { onConflict: "order_id,endpoint" });
    if (saveError) throw new Error("Impossible d'activer les notifications sur cet appareil.");
    return { ok: true };
  });

export const orderPushSubscriptionStatus = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => OrderPushEndpointInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (!isTrustedPushEndpoint(data.endpoint)) return { enabled: false };
    const { data: order } = await db.from("orders").select("id")
      .eq("tracking_token", data.trackingToken).maybeSingle();
    if (!order) return { enabled: false };
    const { data: subscription } = await db.from("order_push_subscriptions").select("id")
      .eq("order_id", order.id).eq("endpoint", data.endpoint).maybeSingle();
    return { enabled: Boolean(subscription) };
  });

export const unsubscribeOrderPush = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => OrderPushEndpointInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (!isTrustedPushEndpoint(data.endpoint)) return { ok: false };
    const { data: order } = await db.from("orders").select("id")
      .eq("tracking_token", data.trackingToken).maybeSingle();
    if (!order) return { ok: false };
    const { error } = await db.from("order_push_subscriptions").delete()
      .eq("order_id", order.id).eq("endpoint", data.endpoint);
    if (error) throw new Error("Impossible de désactiver les notifications.");
    return { ok: true };
  });
