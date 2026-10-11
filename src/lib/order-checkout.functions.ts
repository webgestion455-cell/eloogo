import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const ItemSchema = z.object({
  item_id: z.string().uuid(),
  qty: z.number().int().min(1).max(50),
});

const CheckoutInput = z.object({
  slug: z.string().min(1),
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
  origin: z.string().url(),
});

export const startOrderCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => CheckoutInput.parse(d))
  .handler(async ({ data }) => {
    // 1. Placer la commande via la procédure RPC existante
    const { data: placed, error: placeErr } = await db.rpc("place_order", {
      p_slug: data.slug,
      p_type: data.type,
      p_name: data.name,
      p_phone: data.phone,
      p_email: data.email || "",
      p_address: data.type === "delivery" ? data.address : "",
      p_lat: data.lat ?? null,
      p_lng: data.lng ?? null,
      p_zone: data.type === "delivery" ? data.zone ?? null : null,
      p_table: data.type === "dine_in" ? data.table : "",
      p_notes: data.notes,
      p_items: data.items,
      p_promo: data.promo,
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

    // 2. Récupérer les infos du tenant et de son plan
    const { data: tenant } = await db
      .from("tenants")
      .select("id, name, slug, currency, plan_code, settings")
      .eq("slug", data.slug)
      .single();

    if (!tenant) throw new Error("Tenant introuvable");

    const s = (tenant.settings ?? {}) as Record<string, any>;
    const collectionMode = (s.payment_collection_mode as "platform" | "direct") ?? "platform";

    // Commissions ElooGo selon plan : Essentiel = 3%, Pro = 1.5%, Business = 0%
    const planCommission: Record<string, number> = { essentiel: 3, pro: 1.5, business: 0 };
    const commissionRate = collectionMode === "platform" ? (planCommission[tenant.plan_code] ?? 3) : 0;
    const commissionAmount = collectionMode === "platform" ? Math.round((total * commissionRate) / 100) : 0;
    const netAmount = total - commissionAmount;

    // Mise à jour initiale de la commande avec le mode et les montants
    await db
      .from("orders")
      .update({
        payment_method: data.paymentMethod,
        payment_mode: collectionMode,
        payment_status: "unpaid",
        commission_rate: commissionRate,
        commission_amount: commissionAmount,
        net_amount: netAmount,
      })
      .eq("id", order_id);

    // Si espèces ou virement : validation directe
    if (data.paymentMethod === "cash" || data.paymentMethod === "transfer") {
      return { status: "ok" as const, token: tracking_token, number };
    }

    const originUrl = new URL(data.origin).origin;
    const returnUrl = `${originUrl}/track/${tracking_token}?paid=1`;

    // 3. PAIEMENT EN LIGNE : MOBILE MONEY (FedaPay)
    if (data.paymentMethod === "mobile_money") {
      const isPlatform = collectionMode === "platform";
      const key = isPlatform ? process.env["FEDAPAY_SECRET_KEY"] : s.direct_fedapay_secret_key;

      if (!key) {
        console.warn("FedaPay key not configured for mode:", collectionMode);
        return { status: "ok" as const, token: tracking_token, number };
      }

      const envMode = process.env["FEDAPAY_ENV"] ?? (key.startsWith("sk_live") ? "live" : "sandbox");
      const base = envMode === "live" ? "https://api.fedapay.com" : "https://sandbox-api.fedapay.com";
      const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

      const txPayload = {
        description: `Commande #${number} — ${tenant.name}`.slice(0, 100),
        amount: Math.round(total),
        currency: { iso: "XOF" },
        callback_url: returnUrl,
        customer: {
          firstname: data.name.split(" ")[0] || "Client",
          lastname: data.name.split(" ").slice(1).join(" ") || "Client",
          email: data.email || `client_${number}@eloogo.app`,
          phone_number: { number: data.phone },
        },
        custom_metadata: {
          type: "order",
          order_id,
          tenant_id: tenant.id,
          token: tracking_token,
          payment_mode: collectionMode,
        },
      };

      const res = await fetch(`${base}/v1/transactions`, {
        method: "POST",
        headers,
        body: JSON.stringify(txPayload),
      });

      const txJson = (await res.json().catch(() => ({}))) as Record<string, any>;
      const tid = txJson["v1/transaction"]?.id ?? txJson["transaction"]?.id ?? txJson["id"];

      if (!res.ok || !tid) {
        console.error("FedaPay transaction error", txJson);
        throw new Error("Erreur d'initialisation du paiement Mobile Money");
      }

      // Générer le token de redirection
      const tokRes = await fetch(`${base}/v1/transactions/${tid}/token`, { method: "POST", headers });
      const tokJson = (await tokRes.json().catch(() => ({}))) as { url?: string; token?: string };
      const checkoutUrl = tokJson.url ?? (tokJson.token ? `${base.replace("api", "process")}/${tokJson.token}` : null);

      if (!checkoutUrl) throw new Error("Impossible d'obtenir le lien de paiement Mobile Money");

      await db.from("orders").update({ payment_reference: String(tid) }).eq("id", order_id);
      return { status: "redirect" as const, url: checkoutUrl, token: tracking_token };
    }

    // 4. PAIEMENT EN LIGNE : CARTE BANCAIRE (Stripe)
    if (data.paymentMethod === "card") {
      const isPlatform = collectionMode === "platform";
      const key = isPlatform ? process.env["STRIPE_SECRET_KEY"] : s.direct_stripe_secret_key;

      if (!key) {
        console.warn("Stripe key not configured");
        return { status: "ok" as const, token: tracking_token, number };
      }

      // Stripe attend des montants en centimes (pour EUR / USD) ou direct pour XOF
      const currency = (tenant.currency || "EUR").toLowerCase();
      const unitAmount = currency === "xof" ? Math.round(total) : Math.round(total * 100);

      const params = new URLSearchParams({
        mode: "payment",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": currency,
        "line_items[0][price_data][unit_amount]": String(unitAmount),
        "line_items[0][price_data][product_data][name]": `Commande #${number} — ${tenant.name}`,
        "metadata[type]": "order",
        "metadata[order_id]": order_id,
        "metadata[tenant_id]": tenant.id,
        "metadata[token]": tracking_token,
        "metadata[payment_mode]": collectionMode,
        success_url: `${returnUrl}`,
        cancel_url: `${originUrl}/track/${tracking_token}?cancelled=1`,
      });

      const sRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params,
      });

      const sJson = (await sRes.json()) as { id?: string; url?: string; error?: { message: string } };
      if (!sRes.ok || !sJson.url) {
        console.error("Stripe session error:", sJson.error);
        throw new Error(sJson.error?.message || "Erreur de paiement par carte");
      }

      await db.from("orders").update({ payment_reference: sJson.id }).eq("id", order_id);
      return { status: "redirect" as const, url: sJson.url, token: tracking_token };
    }

    return { status: "ok" as const, token: tracking_token, number };
  });
