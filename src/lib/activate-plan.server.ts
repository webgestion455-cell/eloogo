/** Activates a paid subscription period or fulfils a domain order after provider confirmation. */
export async function activatePaidPeriod(opts: {
  eventId: string;
  provider: string;
  ref: string;
  amount: number;
  currency: string;
  payload: unknown;
  priceUsd?: number | null;
}) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

  const alreadyApplied = async () => {
    if (opts.ref.startsWith("dom:")) {
      const [, domainId] = opts.ref.split(":");
      const { data } = await db
        .from("domains")
        .select("status, payment_ref")
        .eq("id", domainId ?? "")
        .maybeSingle();
      return Boolean(data && data.payment_ref === opts.eventId && ["pending_dns", "active"].includes(data.status));
    }

    const [tenant] = opts.ref.split(":");
    if (!tenant) return false;
    const { data } = await db
      .from("subscriptions")
      .select("id")
      .eq("tenant_id", tenant)
      .eq("provider_ref", opts.eventId)
      .eq("status", "active")
      .maybeSingle();
    return Boolean(data);
  };

  if (["fedapay", "qospay"].includes(opts.provider) && !opts.ref.startsWith("dom:")) {
    const [tenantId, planCode, cycle] = opts.ref.split(":");
    const { data: price, error: priceError } = await db.from("plan_prices")
      .select("currency, monthly, yearly").eq("plan_code", planCode ?? "").eq("region", "africa").maybeSingle();
    const expected = Number(cycle === "yearly" ? price?.yearly : price?.monthly);
    const actual = Number(opts.amount);
    if (priceError || !price || String(price.currency).toUpperCase() !== "XOF"
      || String(opts.currency).toUpperCase() !== "XOF" || !Number.isFinite(actual)
      || Math.round(actual) !== Math.round(expected) || !tenantId || !["pro", "business"].includes(planCode ?? "")) {
      console.error("Payment subscription amount/plan mismatch", { eventId: opts.eventId, planCode, cycle,
        expectedCurrency: price?.currency ?? null, actualCurrency: opts.currency,
        expectedAmount: Number.isFinite(expected) ? expected : null, actualAmount: Number.isFinite(actual) ? actual : null });
      await db.rpc("notify_platform_admins", { p_event_key: "platform.payment.subscription_amount_mismatch",
        p_title: "Abonnement à vérifier",
        p_body: "Une transaction d’abonnement présente un montant, une devise ou une référence incohérente. Aucune activation automatique n’a été effectuée." });
      return false;
    }
  }

  const { error: eventError } = await db.from("payment_events").insert({
    id: opts.eventId,
    type: `${opts.provider}.paid`,
    payload: opts.payload as never,
  });

  if (eventError) {
    if (eventError.code === "23505") return alreadyApplied();
    console.error("Payment event persistence failed:", eventError);
    return false;
  }

  const retryableFailure = async (message: string) => {
    console.error(message);
    await db.from("payment_events").delete().eq("id", opts.eventId);
    return false;
  };

  if (opts.ref.startsWith("dom:")) {
    const { fulfillDomainOrder } = await import("./registrar.server");
    const [, domainId, years] = opts.ref.split(":");
    try {
      const currency = String(opts.currency).toUpperCase();
      if (currency !== "USD" && currency !== "XOF") return retryableFailure("Unsupported domain payment currency");
      const fulfilled = await fulfillDomainOrder({
        domainId: domainId ?? "",
        paymentRef: opts.eventId,
        paidAmount: Number(opts.amount),
        currency,
        years: Number(years) || 1,
      });
      if (fulfilled) return true;
      if (await alreadyApplied()) return true;
      return retryableFailure("Domain payment fulfillment did not complete");
    } catch (error) {
      return retryableFailure(`Domain payment fulfillment threw: ${String(error)}`);
    }
  }

  const [tenant, plan, cycle] = opts.ref.split(":");
  if (!tenant || !plan) return retryableFailure("Invalid paid-period reference");

  const end = new Date(Date.now() + (cycle === "yearly" ? 365 : 30) * 864e5).toISOString();
  const { error: subscriptionError } = await db
    .from("subscriptions")
    .upsert({
      tenant_id: tenant,
      plan_code: plan,
      status: "active",
      provider: opts.provider,
      provider_ref: opts.eventId,
      billing_cycle: cycle ?? "monthly",
      current_period_end: end,
      cancel_at_period_end: false,
    }, { onConflict: "tenant_id" });
  if (subscriptionError) return retryableFailure("Subscription activation failed");

  const { error: tenantError } = await db.from("tenants").update({ plan_code: plan }).eq("id", tenant);
  if (tenantError) return retryableFailure("Tenant plan update failed");

  const { data: existingInvoice, error: invoiceLookupError } = await db
    .from("invoices")
    .select("id")
    .eq("provider_ref", opts.eventId)
    .maybeSingle();
  if (invoiceLookupError) return retryableFailure("Invoice lookup failed");

  if (!existingInvoice) {
    const { error: invoiceError } = await db.from("invoices").insert({
      tenant_id: tenant,
      provider_ref: opts.eventId,
      amount: opts.amount,
      currency: opts.currency,
      status: "payée",
      period_end: end,
    });
    if (invoiceError) return retryableFailure("Invoice creation failed");
  }

  return true;
}
