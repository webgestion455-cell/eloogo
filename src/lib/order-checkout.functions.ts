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
    // Vérifier la configuration AVANT de créer une commande ou d'incrémenter les statistiques client.
    const { data: tenant, error: tenantError } = await db
      .from("tenants")
      .select("id, name, slug, currency, plan_code, settings")
      .eq("slug", data.slug.toLowerCase())
      .eq("status", "active")
      .maybeSingle();

    if (tenantError || !tenant) throw new Error("Entreprise introuvable ou inactive.");

    const s = (tenant.settings ?? {}) as Record<string, any>;
    const collectionMode = (s.payment_collection_mode as "platform" | "direct") ?? "platform";
    const configuredMethods = Array.isArray(s.payment_methods) ? s.payment_methods : ["cash", "mobile_money"];
    const allowedMethods = configuredMethods.filter((m: unknown): m is string =>
      typeof m === "string" && ["cash", "mobile_money", "card", "transfer"].includes(m)
    );

    if (!allowedMethods.includes(data.paymentMethod)) {
      throw new Error("Ce moyen de paiement n'est pas activé par l'établissement. Actualisez la page et choisissez un moyen disponible.");
    }

    const { data: paymentSecrets } = await db
      .from("tenant_payment_secrets")
      .select("fedapay_secret_key, stripe_secret_key")
      .eq("tenant_id", tenant.id)
      .maybeSingle();

    const fedapayKey = collectionMode === "platform" ? process.env["FEDAPAY_SECRET_KEY"] : paymentSecrets?.fedapay_secret_key;
    const stripeKey = collectionMode === "platform" ? process.env["STRIPE_SECRET_KEY"] : paymentSecrets?.stripe_secret_key;

    if (data.paymentMethod === "mobile_money" && !fedapayKey) {
      throw new Error("Le paiement Mobile Money n'est pas configuré pour cet établissement. Choisissez un autre moyen de paiement.");
    }
    if (data.paymentMethod === "card" && !stripeKey) {
      throw new Error("Le paiement par carte n'est pas configuré pour cet établissement. Choisissez un autre moyen de paiement.");
    }

    // Créer la commande seulement après validation des méthodes et des passerelles.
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

    // Les paramètres validés ci-dessus sont réutilisés pour calculer les commissions.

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
    const cancelUrl = `${originUrl}/s/${encodeURIComponent(data.slug)}?payment_cancelled=1&order_id=${encodeURIComponent(order_id)}&tracking_token=${encodeURIComponent(tracking_token)}`;
    // FedaPay renvoie ici l'ID et le statut réel de la transaction (approved/canceled/declined).
    const fedapayReturnUrl = `${originUrl}/s/${encodeURIComponent(data.slug)}?order_id=${encodeURIComponent(order_id)}&tracking_token=${encodeURIComponent(tracking_token)}`;
    const successUrl = `${originUrl}/track/${encodeURIComponent(tracking_token)}?payment_pending=1`;

    // CAS 2 : PAIEMENT EN LIGNE MOBILE MONEY (FedaPay)
    if (data.paymentMethod === "mobile_money") {
      const isPlatform = collectionMode === "platform";
      const key = fedapayKey;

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
      const key = stripeKey;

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
  .inputValidator((d: unknown) =>
    z.object({ orderId: z.string().uuid(), trackingToken: z.string().min(16).max(200) }).parse(d)
  )
  .handler(async ({ data }) => {
    // Le jeton de suivi lie l'annulation à la commande concernée. Un retour navigateur ne peut
    // jamais annuler une commande dont le webhook a déjà confirmé le paiement.
    const { data: order, error } = await db
      .from("orders")
      .select("id, status, payment_status")
      .eq("id", data.orderId)
      .eq("tracking_token", data.trackingToken)
      .maybeSingle();

    if (error) throw new Error("Impossible de vérifier le statut de la commande.");
    if (!order) return { ok: false, paymentStatus: "not_found" as const };
    if (order.payment_status !== "unpaid") return { ok: false, paymentStatus: order.payment_status };

    const { data: updatedOrder, error: updateError } = await db
      .from("orders")
      .update({ status: "cancelled", payment_status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("payment_status", "unpaid")
      .select("payment_status")
      .maybeSingle();

    if (updateError) throw new Error("Impossible d'annuler la commande en attente.");
    if (!updatedOrder) {
      const { data: latestOrder } = await db
        .from("orders")
        .select("payment_status")
        .eq("id", order.id)
        .eq("tracking_token", data.trackingToken)
        .maybeSingle();
      return { ok: false, paymentStatus: latestOrder?.payment_status ?? "not_found" };
    }
    return { ok: true, paymentStatus: "cancelled" as const };
  });
