import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { discoverQosPayOperators } from "@/lib/qospay.server";
import { createQosPayIntent, reconcileQosPayIntent } from "@/lib/qospay-payment.server";

export const getQosPayOperators = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { visibleMethods } = await import("@/lib/payment-visibility.server");
    if (!(await visibleMethods()).qospay) return { status: "disabled" as const, countries: [] };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    try {
      const countries = await discoverQosPayOperators();
      await db.from("payment_providers").update({
        api_status: "connected",
        last_checked_at: new Date().toISOString(),
        last_error: null,
        webhook_url: "https://eloogo.app/api/webhooks/qospay",
      }).eq("id", "qospay");
      return {
        status: "ok" as const,
        countries: countries.filter((country) =>
          (country.providerServiceType === "Collection" || country.providerServiceType === "CollectionAndFundsTransfer") &&
          country.currencies.some((currency) => currency.toUpperCase() === "XOF"),
        ),
      };
    } catch (error) {
      await db.from("payment_providers").update({
        api_status: "error",
        last_checked_at: new Date().toISOString(),
        last_error: error instanceof Error ? error.message.slice(0, 160) : "QOSPAY unavailable",
      }).eq("id", "qospay");
      throw error;
    }
  });

export const createQosPayLiveMessageCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    tenantId: z.string().uuid(),
    quantity: z.number().int().min(1).max(1000000),
    countryCode: z.string().trim().min(1).max(8),
    currencyCode: z.string().trim().length(3),
    operatorId: z.string().trim().min(1).max(80),
    msisdn: z.string().trim().min(6).max(24),
  }).parse(value))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenant } = await context.supabase.from("tenants").select("id,sector").eq("id", data.tenantId).maybeSingle();
    if (!tenant || tenant.sector !== "live_chat") throw new Error("wrong_sector");
    const { visibleMethods } = await import("@/lib/payment-visibility.server");
    if (!(await visibleMethods()).qospay) return { status: "not_configured" as const };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: pricing, error } = await db.from("platform_live_message_settings").select("unit_price_fcfa").eq("id", true).maybeSingle();
    if (error) throw new Error("pricing_unavailable");
    const unitPrice = pricing?.unit_price_fcfa ?? 25;
    const total = data.quantity * unitPrice;
    if (!Number.isSafeInteger(total) || total <= 0 || total > 25000000) throw new Error("invalid_message_quantity");
    if (data.currencyCode.toUpperCase() !== "XOF") throw new Error("invalid_payment_currency");

    const { data: purchase, error: purchaseError } = await db.from("tenant_live_message_purchases")
      .insert({ tenant_id: tenant.id, message_quantity: data.quantity, unit_price_fcfa: unitPrice, provider: "qospay", status: "pending" })
      .select("id").single();
    if (purchaseError || !purchase) throw new Error("purchase_create_failed");

    try {
      const intent = await createQosPayIntent({
        tenantId: tenant.id,
        purpose: "live_messages",
        amount: total,
        currencyCode: "XOF",
        countryCode: data.countryCode,
        operatorId: data.operatorId,
        msisdn: data.msisdn,
        email: context.claims?.email ?? undefined,
        metadata: { purchase_id: purchase.id, quantity: data.quantity },
      });
      return { ...intent, total_fcfa: total, quantity: data.quantity };
    } catch (error) {
      await db.from("tenant_live_message_purchases").update({ status: "failed" }).eq("id", purchase.id);
      throw error;
    }
  });

export const checkQosPayPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ transRef: z.string().trim().min(1).max(100) }).parse(value))
  .handler(async ({ data, context }) => {
    const { data: intent } = await (await import("@/integrations/supabase/client.server")).supabaseAdmin
      .from("qospay_payment_intents").select("tenant_id,purpose,metadata").eq("trans_ref", data.transRef).maybeSingle();
    if (!intent) return { status: "unknown" as const };
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: intent.tenant_id, _perm: intent.purpose === "domain" ? "settings.manage" : "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const result = await reconcileQosPayIntent(data.transRef);
    const metadata = (intent.metadata ?? {}) as Record<string, unknown>;
    const paymentInstructions = metadata.provider_instructions && typeof metadata.provider_instructions === "object"
      ? metadata.provider_instructions as Record<string, string>
      : {};
    return { ...result, paymentInstructions };
  });
