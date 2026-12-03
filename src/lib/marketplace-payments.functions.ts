import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayPhone } from "@/lib/fedapay-customer";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { visibleMethods } from "@/lib/payment-visibility.server";

async function marketplaceFedaPayReady() {
  const [{ data: provider }, visible] = await Promise.all([
    supabaseAdmin.from("payment_providers")
      .select("enabled,account_status,maintenance")
      .eq("id", "fedapay").maybeSingle(),
    visibleMethods(),
  ]);
  const key = process.env["FEDAPAY_SECRET_KEY"];
  if (!visible.fedapay || !key || !process.env["FEDAPAY_WEBHOOK_SECRET"]
    || provider?.enabled !== true || provider?.account_status !== "active"
    || provider?.maintenance !== false) return false;

  // Read-only live credential check: never create a transaction to probe a gateway.
  try {
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
    const response = await fetch(`${base}/v1/transactions?per_page=1`, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;
    // Keep the shared provider registry in sync with this successful read-only check.
    const { error: registryError } = await supabaseAdmin.from("payment_providers")
      .update({ api_status: "connected", last_error: null })
      .eq("id", "fedapay");
    return !registryError;
  } catch {
    return false;
  }
}

/** Only return payment choices whose platform gateway is configured and last verified as connected. */
export const getMarketplacePaymentOptions = createServerFn({ method: "GET" }).handler(async () => ({
  methods: (await marketplaceFedaPayReady()) ? ["cash_on_delivery", "fedapay"] : ["cash_on_delivery"],
}));

/** Starts FedaPay for a guest order only after validating the private tracking token server-side. */
export const createGuestMarketplaceFedaPayCheckout = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({
    orderId: z.string().uuid(),
    guestToken: z.string().min(36).max(120),
    phone: z.string().min(8).max(32),
    country: z.string().min(2).max(80),
    email: z.string().email().max(254),
  }).parse(value))
  .handler(async ({ data }) => {
    if (!(await marketplaceFedaPayReady())) throw new Error("payment_not_configured");

    const { data: order, error: lookupError } = await supabaseAdmin.rpc("marketplace_guest_order_payment_details", {
      p_order_id: data.orderId,
      p_guest_token: data.guestToken,
    });
    if (lookupError || !order) throw new Error("order_not_found");
    if (order.payment_method !== "fedapay" || order.status === "cancelled"
      || !["pending", "failed"].includes(String(order.payment_status))) {
      throw new Error("order_not_payable");
    }
    if (order.payment_status === "pending" && order.payment_reference) {
      throw new Error("payment_already_processing");
    }
    const amount = Number(order.total);
    if (String(order.currency).toUpperCase() !== "XOF" || !Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error("unsupported_marketplace_currency");
    }

    const phone = resolveFedaPayPhone(data.phone, data.country);
    if (!phone) throw new Error("payment_phone_required");
    const key = process.env["FEDAPAY_SECRET_KEY"];
    if (!key) throw new Error("payment_not_configured");
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
    const origin = trustedAppOrigin();
    const callback = `${origin}/api/public/fedapay-return?retry_to=${encodeURIComponent("/marketplace/suivi")}`;

    const createResponse = await fetch(`${base}/v1/transactions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        description: `ElooGo Marketplace commande #${order.order_number}`,
        items: 1,
        amount,
        currency: { iso: "XOF" },
        callback_url: callback,
        customer: {
          email: data.email,
          firstname: String(order.buyer_name ?? "Client").trim().split(/\s+/)[0] || "Client",
          lastname: "Marketplace",
          phone_number: phone,
        },
        custom_metadata: {
          type: "marketplace_order",
          marketplace_order_id: String(order.id),
          guest_token_hash: String(order.guest_token_hash),
          amount,
          currency: "XOF",
        },
      }),
    });
    const created = await createResponse.json().catch(() => null) as Record<string, any> | null;
    const transaction = created?.["v1/transaction"] ?? created?.transaction ?? created?.data?.transaction ?? created?.data ?? created;
    const transactionId = transaction?.id;
    if (!createResponse.ok || !transactionId) {
      console.error("Guest Marketplace FedaPay transaction rejected", { status: createResponse.status });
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
    const paymentUrl = tokenJson?.url ?? tokenRoot?.url ?? tokenJson?.data?.url
      ?? (typeof tokenValue === "string" ? `https://fpay.li/${tokenValue}` : null);
    if (!tokenResponse.ok || typeof paymentUrl !== "string" || !/^https:\/\/\//i.test(paymentUrl)) {
      console.error("Guest Marketplace FedaPay token rejected", { status: tokenResponse.status });
      throw new Error("payment_provider_error");
    }

    const { data: updated, error: updateError } = await supabaseAdmin.from("marketplace_orders")
      .update({ payment_reference: `fedapay_${transactionId}`, updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("guest_token_hash", order.guest_token_hash)
      .in("payment_status", ["pending", "failed"])
      .select("id")
      .maybeSingle();
    if (updateError || !updated) throw new Error("payment_reference_save_failed");
    return { status: "redirect" as const, url: paymentUrl };
  });
