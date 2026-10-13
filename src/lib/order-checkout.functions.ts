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
      p_lat: (data.lat ?? null) as number,
      p_lng: (data.lng ?? null) as number,
      p_zone: (data.type === "delivery" ? data.zone ?? null : null) as string,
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

    if (!tenant) {
      await db.from("orders").delete().eq("id", order_id);
      throw new Error("Entreprise introuvable");
    }

    const s = (tenant.settings ?? {}) as Record<string, any>;
    const collectionMode = (s.payment_collection_mode as "platform" | "direct") ?? "platform";
    const { data: paymentSecrets } = await db
      .from("tenant_payment_secrets")
      .select("fedapay_secret_key, stripe_secret_key")
      .eq("tenant_id", tenant.id)
      .maybeSingle();

    // Commissions ElooGo selon plan : Essentiel = 3%, Pro = 1.5%, Business = 0%
    const planCommission: Record<string, number> = { essentiel: 3, pro: 1.5, business: 0 };
    const commissionRate = collectionMode === "platform" ? (planCommission[tenant.plan_code] ?? 3) : 0;
    const commissionAmount = collectionMode === "platform" ? Math.round((total * commissionRate) / 100) : 0;
    const netAmount = total - commissionAmount;

    // Mise à jour de la commande avec le mode et les montants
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

    // CAS 1 : ESPÈCES, COMPTOIR OU PAIEMENT À LA LIVRAISON -> VALIDATION IMMÉDIATE
    if (data.paymentMethod === "cash" || data.paymentMethod === "transfer") {
      return { status: "ok" as const, token: tracking_token, number };
    }

    const originUrl = new URL(data.origin).origin;
    // En cas d'annulation ou d'échec en ligne, on redirige vers le site public avec le paramètre d'annulation
    const cancelUrl = `${originUrl}/s/${encodeURIComponent(data.slug)}?payment_cancelled=1&order_id=${encodeURIComponent(order_id)}`;
    const successUrl = `${originUrl}/track/${tracking_token}?paid=1`;

    // CAS 2 : PAIEMENT EN LIGNE MOBILE MONEY (FedaPay)
    if (data.paymentMethod === "mobile_money") {
      const isPlatform = collectionMode === "platform";
      const key = isPlatform ? process.env["FEDAPAY_SECRET_KEY"] : paymentSecrets?.fedapay_secret_key;

      if (!key) {
        console.warn("FedaPay key not configured for mode:", collectionMode);
        await db.from("orders").delete().eq("id", order_id);
        throw new Error("Passerelle Mobile Money non configurée sur la plateforme. Utilisez le paiement en espèces.");
      }

      const envMode = process.env["FEDAPAY_ENV"] ?? (key.startsWith("sk_live") ? "live" : "sandbox");
      const base = envMode === "live" ? "https://api.fedapay.com" : "https://sandbox-api.fedapay.com";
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
        callback_url: successUrl,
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

        const tokRes = await fetch(`${base}/v1/transactions/${tid}/token`, { method: "POST", headers });
        const tokJson = (await tokRes.json().catch(() => ({}))) as { url?: string; token?: string };
        const checkoutUrl = tokJson.url ?? (tokJson.token ? `${base.replace("api", "process")}/${tokJson.token}` : null);

        if (!checkoutUrl) {
          await db.from("orders").delete().eq("id", order_id);
          throw new Error("Lien de paiement Mobile Money indisponible.");
        }

        await db.from("orders").update({ payment_reference: String(tid) }).eq("id", order_id);
        return { status: "redirect" as const, url: checkoutUrl, token: tracking_token, order_id };
      } catch (err: any) {
        await db.from("orders").delete().eq("id", order_id);
        throw err;
      }
    }

    // CAS 3 : PAIEMENT EN LIGNE CARTE BANCAIRE (Stripe)
    if (data.paymentMethod === "card") {
      const isPlatform = collectionMode === "platform";
      const key = isPlatform ? process.env["STRIPE_SECRET_KEY"] : paymentSecrets?.stripe_secret_key;

      if (!key) {
        console.warn("Stripe key not configured");
        await db.from("orders").delete().eq("id", order_id);
        throw new Error("Paiement par carte bancaire indisponible.");
      }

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
        success_url: successUrl,
        cancel_url: cancelUrl,
      });

      try {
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
          await db.from("orders").delete().eq("id", order_id);
          throw new Error(sJson.error?.message || "Erreur lors de la création de la session de paiement par carte.");
        }

        await db.from("orders").update({ payment_reference: sJson.id }).eq("id", order_id);
        return { status: "redirect" as const, url: sJson.url, token: tracking_token, order_id };
      } catch (err: any) {
        await db.from("orders").delete().eq("id", order_id);
        throw err;
      }
    }

    return { status: "ok" as const, token: tracking_token, number };
  });

/**
 * Nettoyage immédiat d'une commande annulée lors du checkout en ligne
 */
export const cancelPendingOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    // Si la commande est encore unpaid, on la supprime ou on la marque annulée
    const { data: o } = await db.from("orders").select("id, payment_status").eq("id", data.orderId).maybeSingle();
    if (o && o.payment_status === "unpaid") {
      await db.from("orders").delete().eq("id", data.orderId);
    }
    return { ok: true };
  });
