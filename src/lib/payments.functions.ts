import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone, resolveFedaPayPhone } from "@/lib/fedapay-customer";

export const paymentsConfigured = createServerFn({ method: "GET" }).handler(async () => {
  const { visibleMethods } = await import("./payment-visibility.server");
  const visible = await visibleMethods();
  return {
    paypal: Boolean(process.env["PAYPAL_CLIENT_ID"] && process.env["PAYPAL_CLIENT_SECRET"]) && visible.paypal,
    fedapay: Boolean(process.env["FEDAPAY_SECRET_KEY"] && process.env["FEDAPAY_WEBHOOK_SECRET"]) && visible.fedapay,
    visible,
  };
});

/**
 * One-period subscription payment with PayPal or Mobile Money (FedaPay: MTN, Moov, Orange, Wave…).
 * Amount comes from plan_prices (server-side), never from the browser. Reports not_configured without keys.
 */
export const createAltCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), plan: z.enum(["pro", "business"]), cycle: z.enum(["monthly", "yearly"]), region: z.enum(["africa", "europe", "north_america", "world"]), provider: z.enum(["paypal", "fedapay"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
    const retryTo = `/app/${tenantInfo.slug}/billing?plan=${data.plan}&cycle=${data.cycle}`;
    const { data: pr } = await context.supabase.from("plan_prices").select("currency, monthly, yearly").eq("plan_code", data.plan).eq("region", data.region).single();
    if (!pr) throw new Error("invalid_plan");
    const amount = Number(data.cycle === "yearly" ? pr.yearly : pr.monthly);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("invalid_plan");
    if (data.provider !== "paypal" && (data.region !== "africa" || String(pr.currency).toUpperCase() !== "XOF")) throw new Error("invalid_payment_region");
    const origin = trustedAppOrigin();
    const ref = `${data.tenantId}:${data.plan}:${data.cycle}`;
    const { visibleMethods } = await import("./payment-visibility.server");
    const vis = await visibleMethods();
    if (data.provider === "paypal" ? !vis.paypal : !vis.fedapay) return { status: "not_configured" as const };
    if (data.provider === "fedapay" && !process.env["FEDAPAY_WEBHOOK_SECRET"]) return { status: "not_configured" as const };
    if (data.provider === "paypal") {
      const id = process.env["PAYPAL_CLIENT_ID"], secret = process.env["PAYPAL_CLIENT_SECRET"];
      if (!id || !secret) return { status: "not_configured" as const };
      const base = process.env["PAYPAL_ENV"] === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
      const tok = await fetch(`${base}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
      const { access_token } = (await tok.json()) as { access_token?: string };
      if (!access_token) throw new Error("payment_provider_error");
      const currency = pr.currency === "XOF" ? "EUR" : pr.currency; // PayPal does not settle XOF
      const value = pr.currency === "XOF" ? (amount / 655.957).toFixed(2) : amount.toFixed(2);
      const r = await fetch(`${base}/v2/checkout/orders`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", "PayPal-Request-Id": `${ref}:${Math.floor(Date.now() / 60000)}` },
        body: JSON.stringify({ intent: "CAPTURE", purchase_units: [{ custom_id: ref, description: `ElooGo ${data.plan} (${data.cycle})`, amount: { currency_code: currency, value } }],
          application_context: { return_url: `${origin}/api/public/paypal-return?retry_to=${encodeURIComponent(retryTo)}`, cancel_url: `${origin}/paiement/annule?retry_to=${encodeURIComponent(retryTo)}`, brand_name: "ElooGo" } }) });
      const j = (await r.json()) as { links?: { rel: string; href: string }[] };
      const url = j.links?.find((l) => l.rel === "approve")?.href;
      if (!url) throw new Error("payment_provider_error");
      return { status: "redirect" as const, url };
    }
    const key = process.env["FEDAPAY_SECRET_KEY"];
    if (!key) return { status: "not_configured" as const };
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
    const { data: tenantContact } = await context.supabase.from("tenants").select("phone,country").eq("id", data.tenantId).maybeSingle();
    const claimPhone = (context.claims as typeof context.claims & { phone?: string })?.phone;
    const phoneNumber = resolveFedaPayCustomerPhone(tenantContact?.phone, tenantContact?.country, claimPhone);
    const email = context.claims?.email ?? "";
    if (!email) throw new Error("payment_email_required");
    if (!phoneNumber) throw new Error("payment_phone_required");
    let transactionResponse: Response;
    try {
      transactionResponse = await fetch(`${base}/v1/transactions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          description: `ElooGo ${data.plan} (${data.cycle})`,
          items: 1,
          amount: Math.round(amount),
          currency: { iso: "XOF" },
          callback_url: `${origin}/api/public/fedapay-return?retry_to=${encodeURIComponent(retryTo)}`,
          customer: { email, firstname: "Client", lastname: "ElooGo", phone_number: phoneNumber },
          custom_metadata: { ref, plan: data.plan, cycle: data.cycle, region: data.region, amount: Math.round(amount), currency: "XOF" },
        }),
      });
    } catch (error) {
      console.error("FedaPay subscription transaction request failed", error instanceof Error ? error.name : "unknown");
      throw new Error("payment_provider_unavailable");
    }
    const transactionJson = await transactionResponse.json().catch(() => null) as Record<string, any> | null;
    const transaction = transactionJson?.["v1/transaction"]
      ?? transactionJson?.transaction
      ?? transactionJson?.data?.transaction
      ?? transactionJson?.data
      ?? transactionJson;
    const tid = transaction?.id;
    if (!transactionResponse.ok || !tid) {
      console.error("FedaPay subscription transaction rejected", {
        status: transactionResponse.status,
        providerMessage: transactionJson?.message,
        hasErrors: Boolean(transactionJson?.errors),
      });
      throw new Error("payment_provider_error");
    }

    let tokenResponse: Response;
    try {
      tokenResponse = await fetch(`${base}/v1/transactions/${tid}/token`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      console.error("FedaPay subscription token request failed", error instanceof Error ? error.name : "unknown");
      throw new Error("payment_provider_unavailable");
    }
    const tokenJson = await tokenResponse.json().catch(() => null) as Record<string, any> | null;
    const tokenRoot = tokenJson?.["v1/token"]
      ?? (typeof tokenJson?.token === "object" ? tokenJson.token : undefined)
      ?? tokenJson?.data?.token;
    const tokenValue = typeof tokenJson?.token === "string" ? tokenJson.token : tokenRoot?.token;
    const paymentUrl = tokenJson?.url ?? tokenRoot?.url ?? tokenJson?.data?.url
      ?? (typeof tokenValue === "string" ? `https://fpay.li/${tokenValue}` : null);
    if (!tokenResponse.ok || !paymentUrl || !/^https:\/\//i.test(paymentUrl)) {
      console.error("FedaPay subscription token rejected", {
        status: tokenResponse.status,
        providerMessage: tokenJson?.message,
        hasErrors: Boolean(tokenJson?.errors),
      });
      throw new Error("payment_provider_error");
    }
    return { status: "redirect" as const, url: paymentUrl };
  });

/** Marketplace checkout: amount, currency and ownership are re-read server-side before opening FedaPay. */
export const createMarketplaceFedaPayCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    orderId: z.string().uuid(),
    phone: z.string().min(8).max(32),
    country: z.string().min(2).max(80),
    email: z.string().email().max(254).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { visibleMethods } = await import("./payment-visibility.server");
    const visible = await visibleMethods();
    const key = process.env["FEDAPAY_SECRET_KEY"];
    const webhookSecret = process.env["FEDAPAY_WEBHOOK_SECRET"];
    if (!visible.fedapay || !key || !webhookSecret) throw new Error("payment_not_configured");
    const buyerId = String((context.claims as { sub?: string }).sub ?? "");
    if (!buyerId) throw new Error("authentication_required");
    const { data: order, error } = await context.supabase
      .from("marketplace_orders")
      .select("id,buyer_user_id,total,currency,payment_method,payment_status,payment_reference,status,buyer_name")
      .eq("id", data.orderId)
      .eq("buyer_user_id", buyerId)
      .maybeSingle();
    if (error || !order) throw new Error("order_not_found");
    if (order.payment_method !== "fedapay" || !["pending", "failed"].includes(order.payment_status) || order.status === "cancelled") {
      throw new Error("order_not_payable");
    }
    if (order.payment_status === "pending" && order.payment_reference) throw new Error("payment_already_processing");
    const currency = String(order.currency ?? "").toUpperCase();
    const amount = Number(order.total);
    if (currency !== "XOF" || !Number.isSafeInteger(amount) || amount <= 0) throw new Error("unsupported_marketplace_currency");
    const phone = (await import("@/lib/fedapay-customer")).resolveFedaPayPhone(data.phone, data.country);
    const email = data.email ?? context.claims?.email ?? "";
    if (!phone) throw new Error("payment_phone_required");
    if (!email) throw new Error("payment_email_required");
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
    const origin = trustedAppOrigin();
    const callback = `${origin}/api/public/fedapay-return?retry_to=${encodeURIComponent(`/marketplace/commande/${order.id}`)}`;
    const createResponse = await fetch(`${base}/v1/transactions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        description: `ElooGo Marketplace commande ${order.id}`,
        items: 1,
        amount,
        currency: { iso: "XOF" },
        callback_url: callback,
        customer: { email, firstname: String(order.buyer_name ?? "Client").split(/\s+/)[0], lastname: "Marketplace", phone_number: phone },
        custom_metadata: { type: "marketplace_order", marketplace_order_id: order.id, buyer_user_id: buyerId, amount, currency: "XOF" },
      }),
    });
    const createJson = await createResponse.json().catch(() => null) as Record<string, any> | null;
    const transaction = createJson?.["v1/transaction"] ?? createJson?.transaction ?? createJson?.data?.transaction ?? createJson?.data ?? createJson;
    const transactionId = transaction?.id;
    if (!createResponse.ok || !transactionId) {
      console.error("Marketplace FedaPay transaction creation failed", { status: createResponse.status });
      throw new Error("payment_provider_error");
    }
    const tokenResponse = await fetch(`${base}/v1/transactions/${encodeURIComponent(String(transactionId))}/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    const tokenJson = await tokenResponse.json().catch(() => null) as Record<string, any> | null;
    const tokenRoot = tokenJson?.["v1/token"] ?? (typeof tokenJson?.token === "object" ? tokenJson.token : undefined) ?? tokenJson?.data?.token;
    const tokenValue = typeof tokenJson?.token === "string" ? tokenJson.token : tokenRoot?.token;
    const paymentUrl = tokenJson?.url ?? tokenRoot?.url ?? tokenJson?.data?.url ?? (typeof tokenValue === "string" ? `https://fpay.li/${tokenValue}` : null);
    if (!tokenResponse.ok || typeof paymentUrl !== "string" || !/^https:\/\///i.test(paymentUrl)) {
      console.error("Marketplace FedaPay token creation failed", { status: tokenResponse.status });
      throw new Error("payment_provider_error");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: refError } = await supabaseAdmin.from("marketplace_orders")
      .update({ payment_reference: `fedapay_${transactionId}`, updated_at: new Date().toISOString() })
      .eq("id", order.id).eq("buyer_user_id", buyerId).neq("payment_status", "paid");
    if (refError) throw new Error("payment_reference_save_failed");
    return { status: "redirect" as const, url: paymentUrl };
  });


/**
 * InvesTrade deposits reuse ElooGo's configured FedaPay and PayPal merchant accounts.
 * A pending InvesTrade request is created server-side; only provider-confirmed settlement
 * can create the investor's ledger credit.
 */
export const createInvesTradeDepositCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    amount: z.number().min(100).max(1000000),
    provider: z.enum(["fedapay", "paypal"]),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const userId = context.claims?.sub;
    const email = context.claims?.email;
    if (!userId || !email) throw new Error("authentication_required");
    const { data: profile, error: profileError } = await db
      .from("investrade_profiles").select("phone,country_code,kyc_status")
      .eq("user_id", userId).maybeSingle();
    if (profileError || !profile) throw new Error("investor_profile_required");
    // Deposits and investment orders are available before KYC approval. Identity verification
    // is required only by the withdrawal flow.

    const { visibleMethods } = await import("./payment-visibility.server");
    const visible = await visibleMethods();
    if (data.provider === "fedapay") {
      if (!visible.fedapay || !process.env["FEDAPAY_SECRET_KEY"] || !process.env["FEDAPAY_WEBHOOK_SECRET"])
        return { status: "not_configured" as const };
    }
    if (data.provider === "paypal" && (!process.env["PAYPAL_CLIENT_ID"] || !process.env["PAYPAL_CLIENT_SECRET"]))
      return { status: "not_configured" as const };

    const claimPhone = (context.claims as typeof context.claims & { phone?: string })?.phone;
    // InvesTrade stores a country ISO code and a phone which may be local or E.164.
    // Normalize against that country first; if the profile number is incomplete,
    // use the authenticated phone and finally infer the country from an international prefix.
    const fedapayCustomer = data.provider === "fedapay"
      ? resolveFedaPayPhone(profile.phone, profile.country_code)
        ?? resolveFedaPayPhone(claimPhone, profile.country_code)
        ?? resolveFedaPayPhone(profile.phone, null)
        ?? resolveFedaPayPhone(claimPhone, null)
      : null;
    const fedapayXofCountries = ["BJ", "BF", "CI", "GW", "ML", "NE", "SN", "TG"];
    if (data.provider === "fedapay" && !fedapayCustomer) throw new Error("phone_required");
    if (data.provider === "fedapay" && !fedapayXofCountries.includes(fedapayCustomer!.country.toUpperCase())) {
      throw new Error("fedapay_country_unsupported");
    }
    const providerCurrency = data.provider === "fedapay" ? "XOF" : "USD";
    let providerAmount = Number(data.amount.toFixed(2));
    let exchangeRate = 1;
    if (data.provider === "fedapay") {
      // Do not let one public FX endpoint outage block every InvesTrade deposit.
      // Both sources return the USD/XOF market rate; persist the exact rate used.
      const rateSources = [
        "https://open.er-api.com/v6/latest/USD",
        "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
        "https://latest.currency-api.pages.dev/v1/currencies/usd.json",
      ];
      let rate = 0;
      for (const url of rateSources) {
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(6500), headers: { Accept: "application/json" } });
          const json = await response.json().catch(() => null) as {
            result?: string; rates?: Record<string, number>; usd?: Record<string, number>;
            date?: string; time_last_update_unix?: number;
          } | null;
          const candidate = Number(json?.rates?.["XOF"] ?? json?.usd?.["xof"]);
          const rateDate = json?.date ? Date.parse(json.date) : Number(json?.time_last_update_unix ?? 0) * 1000;
          const fresh = !rateDate || (Number.isFinite(rateDate) && Date.now() - rateDate < 4 * 24 * 60 * 60 * 1000);
          if (response.ok && Number.isFinite(candidate) && candidate > 0 && fresh
            && (!url.includes("open.er-api.com") || json?.result === "success")) {
            rate = candidate;
            break;
          }
        } catch (error) {
          console.warn("InvesTrade FX source unavailable", new URL(url).hostname, error instanceof Error ? error.name : "unknown");
        }
      }
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("exchange_rate_unavailable");
      exchangeRate = rate;
      providerAmount = Math.round(data.amount * rate);
      if (!Number.isSafeInteger(providerAmount) || providerAmount <= 0) throw new Error("invalid_deposit_amount");
      if (!fedapayCustomer) throw new Error("phone_required");
    }

    const { data: request, error: insertError } = await db.from("investrade_deposit_requests").insert({
      user_id: userId, amount: Number(data.amount.toFixed(2)), currency: "USD",
      payment_method: data.provider, payment_reference: null, status: "submitted",
      provider_amount: providerAmount, provider_currency: providerCurrency, exchange_rate: exchangeRate,
    }).select("id").single();
    if (insertError || !request) throw new Error("deposit_request_failed");

    const configuredOrigin = trustedAppOrigin();
    // Match the canonical origin used by InvesTrade's isolated Supabase session.
    const origin = configuredOrigin.includes("localhost") ? configuredOrigin : "https://eloogo.app";
    try {
      if (data.provider === "paypal") {
        const id = process.env["PAYPAL_CLIENT_ID"]!;
        const secret = process.env["PAYPAL_CLIENT_SECRET"]!;
        const base = process.env["PAYPAL_ENV"] === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
        const tokenResponse = await fetch(`${base}/v1/oauth2/token`, {
          method: "POST", headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: "grant_type=client_credentials", signal: AbortSignal.timeout(12000),
        });
        const tokenJson = await tokenResponse.json().catch(() => ({})) as { access_token?: string };
        if (!tokenResponse.ok || !tokenJson.access_token) throw new Error("paypal_auth_failed");
        const orderResponse = await fetch(`${base}/v2/checkout/orders`, {
          method: "POST",
          headers: { Authorization: `Bearer ${tokenJson.access_token}`, "Content-Type": "application/json", "PayPal-Request-Id": `it-${request.id}` },
          body: JSON.stringify({
            intent: "CAPTURE",
            purchase_units: [{ custom_id: `investrade:${request.id}`, description: "InvesTrade investor deposit", amount: { currency_code: "USD", value: data.amount.toFixed(2) } }],
            application_context: {
              return_url: `${origin}/api/public/paypal-return?retry_to=${encodeURIComponent("/investrade")}`,
              cancel_url: `${origin}/investrade?deposit=cancelled`, brand_name: "ElooGo InvesTrade",
            },
          }),
          signal: AbortSignal.timeout(15000),
        });
        const orderJson = await orderResponse.json().catch(() => ({})) as { id?: string; links?: { rel: string; href: string }[] };
        const approval = orderJson.links?.find(link => link.rel === "approve")?.href;
        if (!orderResponse.ok || !orderJson.id || !approval || !/^https:\/\//i.test(approval)) throw new Error("paypal_order_failed");
        const { error: referenceError } = await db.from("investrade_deposit_requests").update({ provider_reference: orderJson.id }).eq("id", request.id);
        if (referenceError) throw new Error("deposit_reference_save_failed");
        return { status: "redirect" as const, url: approval };
      }

      const key = String(process.env["FEDAPAY_SECRET_KEY"] ?? "").trim();
      const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
      const phoneNumber = fedapayCustomer;
      if (!phoneNumber) throw new Error("phone_required");
      const createResponse = await fetch(`${base}/v1/transactions`, {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "InvesTrade investor deposit",
          amount: providerAmount, currency: { iso: "XOF" }, items: 1,
          callback_url: `${origin}/api/public/fedapay-return?retry_to=${encodeURIComponent("/investrade?view=deposit")}`,
          customer: { email, firstname: "InvesTrade", lastname: "Investor", phone_number: phoneNumber },
          custom_metadata: {
            type: "investrade_deposit", request_id: request.id, user_id: userId,
            amount_usd: Number(data.amount.toFixed(2)), amount_xof: providerAmount,
            currency: "XOF", exchange_rate: exchangeRate,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      const createJson = await createResponse.json().catch(() => null) as Record<string, any> | null;
      const transaction = createJson?.["v1/transaction"] ?? createJson?.transaction ?? createJson?.data?.transaction ?? createJson?.data ?? createJson;
      const transactionId = transaction?.id;
      if (!createResponse.ok || !transactionId) {
        console.error("InvesTrade FedaPay transaction rejected", {
          status: createResponse.status,
          providerCode: createJson?.code,
          providerMessage: typeof createJson?.message === "string" ? createJson.message.slice(0, 180) : undefined,
          hasErrors: Boolean(createJson?.errors),
        });
        throw new Error("fedapay_transaction_failed");
      }
      const { error: transactionReferenceError } = await db.from("investrade_deposit_requests")
        .update({ provider_reference: String(transactionId) }).eq("id", request.id);
      if (transactionReferenceError) throw new Error("deposit_reference_save_failed");
      const tokenResponse = await fetch(`${base}/v1/transactions/${encodeURIComponent(String(transactionId))}/token`, {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      const tokenJson = await tokenResponse.json().catch(() => null) as Record<string, any> | null;
      const tokenRoot = tokenJson?.["v1/token"]
        ?? (typeof tokenJson?.token === "object" ? tokenJson.token : undefined)
        ?? tokenJson?.data?.token;
      const tokenValue = typeof tokenJson?.token === "string" ? tokenJson.token : tokenRoot?.token;
      // Match the exact hosted-checkout URL handling already used by
      // ElooGo principal subscriptions: FedaPay returns the hosted URL in
      // the token response's url field (or its documented nested form).
      const paymentUrl = tokenJson?.["v1/transaction"]?.payment_url
        ?? tokenJson?.transaction?.payment_url
        ?? tokenJson?.data?.transaction?.payment_url
        ?? tokenJson?.payment_url
        ?? tokenJson?.url
        ?? tokenRoot?.payment_url
        ?? tokenRoot?.url
        ?? tokenJson?.data?.payment_url
        ?? tokenJson?.data?.url
        ?? (typeof tokenValue === "string" ? `https://fpay.li/${tokenValue}` : null);
      if (!tokenResponse.ok || typeof paymentUrl !== "string" || !/^https:\/\//i.test(paymentUrl)) {
        console.error("InvesTrade FedaPay checkout URL rejected", {
          status: tokenResponse.status,
          providerCode: tokenJson?.code,
          hasErrors: Boolean(tokenJson?.errors),
          providerMessage: typeof tokenJson?.message === "string" ? tokenJson.message.slice(0, 180) : undefined,
          hasPaymentUrl: Boolean(tokenJson?.["v1/transaction"]?.payment_url || tokenJson?.payment_url),
        });
        throw new Error("fedapay_token_failed");
      }
      return { status: "redirect" as const, url: paymentUrl };
    } catch (error) {
      await db.from("investrade_deposit_requests").update({ status: "cancelled", admin_note: "Le prestataire n'a pas pu initialiser le paiement." }).eq("id", request.id);
      const code = error instanceof Error ? error.message : "payment_provider_unavailable";
      console.error("InvesTrade deposit checkout failed:", code);
      throw new Error(["exchange_rate_unavailable", "fedapay_region_unsupported", "phone_required", "fedapay_transaction_failed", "fedapay_token_failed", "deposit_reference_save_failed"].includes(code) ? code : "payment_provider_unavailable");
    }
  });


export const getInvesTradeDepositMethods = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { visibleMethods } = await import("./payment-visibility.server");
    const visible = await visibleMethods();
    const { data: profile } = await context.supabase.from("investrade_profiles").select("phone,country_code").eq("user_id", context.userId).maybeSingle();
    // Provider visibility is a platform setting, not a profile-completeness test.
    // Keep FedaPay visible whenever the existing merchant integration is enabled;
    // validate the investor's phone/eligible country only when they start checkout.
    return {
      fedapay: Boolean(visible.fedapay && process.env["FEDAPAY_SECRET_KEY"] && process.env["FEDAPAY_WEBHOOK_SECRET"]),
      paypal: Boolean(process.env["PAYPAL_CLIENT_ID"] && process.env["PAYPAL_CLIENT_SECRET"]),
      bank_transfer: true,
    };
  });
