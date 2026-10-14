import { createServerFn } from "@tanstack/react-start";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    const configuredMethods = Array.isArray(s.payment_methods) ? s.payment_methods : [];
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
    const { error: paymentConfigError } = await db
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

    if (paymentConfigError) {
      console.error("Impossible d'enregistrer la configuration de paiement de la commande :", paymentConfigError);
      await db.from("orders").delete().eq("id", order_id).eq("payment_status", "unpaid");
      throw new Error("Impossible de préparer le paiement de cette commande. Veuillez réessayer.");
    }

    // CAS 1 : ESPÈCES, COMPTOIR OU PAIEMENT À LA LIVRAISON -> VALIDATION IMMÉDIATE
    if (data.paymentMethod === "cash" || data.paymentMethod === "transfer") {
      return { status: "ok" as const, token: tracking_token, number };
    }

    const originUrl = trustedAppOrigin();
    // En cas d'annulation ou d'échec en ligne, on redirige vers le site public avec le paramètre d'annulation
    const cancelUrl = `${originUrl}/s/${encodeURIComponent(data.slug)}?payment_cancelled=1&provider=stripe&order_id=${encodeURIComponent(order_id)}&tracking_token=${encodeURIComponent(tracking_token)}`;
    // FedaPay renvoie ici l'ID et le statut réel de la transaction (approved/canceled/declined).
    const fedapayReturnUrl = `${originUrl}/s/${encodeURIComponent(data.slug)}?provider=fedapay&order_id=${encodeURIComponent(order_id)}&tracking_token=${encodeURIComponent(tracking_token)}`;
    const successUrl = `${originUrl}/track/${encodeURIComponent(tracking_token)}?payment_pending=1`;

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

        const tokRes = await fetch(`${base}/v1/transactions/${tid}/token`, { method: "POST", headers });
        const tokJson = (await tokRes.json().catch(() => ({}))) as { url?: string; token?: string };
        const checkoutUrl = tokJson.url ?? (tokJson.token ? `${base.replace("api", "process")}/${tokJson.token}` : null);

        if (!checkoutUrl) {
          await db.from("orders").delete().eq("id", order_id);
          throw new Error("Lien de paiement Mobile Money indisponible.");
        }

        const { error: referenceError } = await db
          .from("orders")
          .update({ payment_reference: String(tid) })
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

    // CAS 3 : PAIEMENT EN LIGNE CARTE BANCAIRE (Stripe)
    if (data.paymentMethod === "card") {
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
      const { data: cancelled, error: cancelError } = await db.rpc("mark_order_payment_cancelled", {
        p_order: order.id,
        p_tracking_token: data.trackingToken,
      });
      if (cancelError) throw new Error("Impossible d'annuler la commande non payée.");
      const result = (cancelled ?? {}) as { ok?: boolean; paymentStatus?: string };
      return {
        ok: result.ok === true,
        paymentStatus: (result.paymentStatus ?? "not_found") as "cancelled" | "paid" | "not_found",
        providerStatus: actualStatus as "canceled" | "declined" | "failed",
      };
    }

    return { ok: true, paymentStatus: order.payment_status, providerStatus: actualStatus || "pending" };
  });

/**
 * Mark a provider cancellation without deleting the order. A later verified webhook
 * may still reconcile a delayed success, and the customer can retry from order tracking.
 */
export const markOrderPaymentCancelled = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    orderId: z.string().uuid(),
    trackingToken: z.string().regex(/^[a-f0-9]{32}$/),
  }).parse(d))
  .handler(async ({ data }) => {
    const { data: result, error } = await db.rpc("mark_order_payment_cancelled", {
      p_order: data.orderId,
      p_tracking_token: data.trackingToken,
    });
    if (error) {
      console.error("Échec de mise à jour du paiement annulé :", error);
      throw new Error("Impossible de mettre à jour le statut du paiement.");
    }
    const value = (result ?? {}) as { ok?: boolean; paymentStatus?: string };
    return { ok: value.ok === true, paymentStatus: value.paymentStatus ?? "not_found" };
  });

/** Secure retry endpoint. Reuses open Stripe sessions and never duplicates an active FedaPay transaction. */
export const resumeOrderPayment = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ trackingToken: z.string().regex(/^[a-f0-9]{32}$/) }).parse(d))
  .handler(async ({ data }) => {
    const { data: order, error: orderError } = await db.from("orders")
      .select("id, tenant_id, number, total, status, payment_status, payment_method, payment_mode, payment_reference, tracking_token, customer_name, customer_phone")
      .eq("tracking_token", data.trackingToken).maybeSingle();
    if (orderError || !order) throw new Error("Commande introuvable.");
    if (order.payment_status === "paid") return { status: "paid" as const };
    if (order.payment_status === "review") return { status: "review" as const };
    if (order.status === "cancelled") return { status: "cancelled" as const };
    if (order.payment_method !== "card" && order.payment_method !== "mobile_money") return { status: "unavailable" as const };

    const { data: tenant, error: tenantError } = await db.from("tenants")
      .select("id, slug, name, currency, settings").eq("id", order.tenant_id).maybeSingle();
    if (tenantError || !tenant) throw new Error("Établissement introuvable.");
    const settings = (tenant.settings ?? {}) as Record<string, unknown>;
    const mode = settings.payment_collection_mode === "direct" ? "direct" : "platform";
    const { data: secrets } = await db.from("tenant_payment_secrets")
      .select("stripe_secret_key, fedapay_secret_key").eq("tenant_id", tenant.id).maybeSingle();
    const stripeKey = mode === "platform" ? process.env["STRIPE_SECRET_KEY"] : secrets?.stripe_secret_key;
    const fedapayKey = mode === "platform" ? process.env["FEDAPAY_SECRET_KEY"] : secrets?.fedapay_secret_key;
    const origin = trustedAppOrigin();

    if (order.payment_method === "card") {
      if (!stripeKey) return { status: "unavailable" as const };
      if (order.payment_reference) {
        const previousResponse = await fetch("https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(order.payment_reference), {
          headers: { Authorization: "Bearer " + stripeKey },
        });
        const previous = await previousResponse.json().catch(() => ({})) as { status?: string; payment_status?: string; url?: string; metadata?: Record<string, string> };
        if (previousResponse.ok && previous.metadata?.["order_id"] === order.id) {
          if (previous.payment_status === "paid") return { status: "pending" as const };
          if (previous.status === "open" && previous.url) return { status: "redirect" as const, url: previous.url };
        } else if (previousResponse.status !== 404) {
          return { status: "pending" as const };
        }
      }
      const { data: claimed, error: claimError } = await db.from("orders").update({ payment_status: "processing", updated_at: new Date().toISOString() })
        .eq("id", order.id).eq("tracking_token", data.trackingToken).in("payment_status", ["unpaid", "pending", "failed", "cancelled"])
        .neq("status", "cancelled").select("id").maybeSingle();
      if (claimError) throw new Error("Impossible de sécuriser une nouvelle tentative de paiement.");
      if (!claimed) return { status: "pending" as const };
      const currency = String(tenant.currency || "EUR").toLowerCase();
      const amount = currency === "xof" ? Math.round(Number(order.total)) : Math.round(Number(order.total) * 100);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Montant de commande invalide.");
      const params = new URLSearchParams({
        mode: "payment",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": currency,
        "line_items[0][price_data][unit_amount]": String(amount),
        "line_items[0][price_data][product_data][name]": "Commande #" + order.number + " — " + tenant.name,
        "metadata[type]": "order", "metadata[order_id]": order.id, "metadata[tenant_id]": tenant.id,
        "metadata[token]": data.trackingToken, "metadata[payment_mode]": mode,
        success_url: origin + "/track/" + encodeURIComponent(data.trackingToken) + "?payment_pending=1",
        cancel_url: origin + "/s/" + encodeURIComponent(tenant.slug) + "?payment_cancelled=1&provider=stripe&order_id=" + encodeURIComponent(order.id) + "&tracking_token=" + encodeURIComponent(data.trackingToken),
      });
      let response: Response;
      try {
        response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
          method: "POST",
          headers: { Authorization: "Bearer " + stripeKey, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": "retry-" + order.id + "-" + Math.floor(Date.now() / 60000) },
          body: params,
        });
      } catch (error) {
        await db.from("orders").update({ payment_status: order.payment_status, updated_at: new Date().toISOString() }).eq("id", order.id).eq("payment_status", "processing");
        console.error("Stripe order retry network failure:", error);
        throw new Error("Connexion au prestataire indisponible. Vous pouvez réessayer sans risque de double commande.");
      }
      const session = await response.json().catch(() => ({})) as { id?: string; url?: string; error?: { message?: string } };
      if (!response.ok || !session.id || !session.url) {
        await db.from("orders").update({ payment_status: order.payment_status, updated_at: new Date().toISOString() }).eq("id", order.id).eq("payment_status", "processing");
        console.error("Stripe order retry failed:", session.error?.message);
        throw new Error("Le prestataire n'a pas pu relancer le paiement. Réessayez dans un instant.");
      }
      const { data: saved, error: updateError } = await db.from("orders").update({
        payment_status: "unpaid", payment_reference: session.id, updated_at: new Date().toISOString(),
      }).eq("id", order.id).eq("tracking_token", data.trackingToken).eq("payment_status", "processing").select("id").maybeSingle();
      if (updateError) throw new Error("La session est prête mais la commande n'a pas pu être actualisée. Contactez le support.");
      if (!saved) return { status: "pending" as const };
      return { status: "redirect" as const, url: session.url };
    }

    if (!fedapayKey) return { status: "unavailable" as const };
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], fedapayKey);
    if (order.payment_reference) {
      const oldResponse = await fetch(base + "/v1/transactions/" + encodeURIComponent(order.payment_reference), {
        headers: { Authorization: "Bearer " + fedapayKey, "Content-Type": "application/json" },
      });
      if (oldResponse.ok) {
        const payload = await oldResponse.json().catch(() => ({})) as Record<string, any>;
        const tx = payload["v1/transaction"] ?? payload.transaction ?? payload;
        const status = String(tx.status ?? "").toLowerCase();
        if (status === "approved") return { status: "pending" as const };
        if (!["canceled", "cancelled", "declined", "failed"].includes(status)) {
          const tokenResponse = await fetch(base + "/v1/transactions/" + encodeURIComponent(order.payment_reference) + "/token", {
            method: "POST", headers: { Authorization: "Bearer " + fedapayKey, "Content-Type": "application/json" },
          });
          const tokenJson = await tokenResponse.json().catch(() => ({})) as { url?: string; token?: string };
          const existingUrl = tokenJson.url ?? (tokenJson.token ? base.replace("api", "process") + "/" + tokenJson.token : null);
          if (tokenResponse.ok && existingUrl) return { status: "redirect" as const, url: existingUrl };
          return { status: "pending" as const };
        }
      } else if (oldResponse.status !== 404) {
        return { status: "pending" as const };
      }
    }
    const { data: claimed, error: claimError } = await db.from("orders").update({ payment_status: "processing", updated_at: new Date().toISOString() })
      .eq("id", order.id).eq("tracking_token", data.trackingToken).in("payment_status", ["unpaid", "pending", "failed", "cancelled"])
      .neq("status", "cancelled").select("id").maybeSingle();
    if (claimError) throw new Error("Impossible de sécuriser une nouvelle tentative de paiement.");
    if (!claimed) return { status: "pending" as const };
    const names = String(order.customer_name ?? "Client").trim().split(/\s+/);
    const callback = origin + "/s/" + encodeURIComponent(tenant.slug) + "?provider=fedapay&order_id=" + encodeURIComponent(order.id) + "&tracking_token=" + encodeURIComponent(data.trackingToken);
    let txResponse: Response;
    try {
      txResponse = await fetch(base + "/v1/transactions", {
        method: "POST",
        headers: { Authorization: "Bearer " + fedapayKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          description: ("Commande #" + order.number + " — " + tenant.name).slice(0, 100),
          amount: Math.round(Number(order.total)), currency: { iso: "XOF" }, callback_url: callback,
          customer: { firstname: names[0] || "Client", lastname: names.slice(1).join(" ") || "Client", phone_number: String(order.customer_phone ?? "") },
          custom_metadata: { type: "order", order_id: order.id, tenant_id: tenant.id, token: data.trackingToken, payment_mode: mode },
        }),
      });
    } catch (error) {
      await db.from("orders").update({ payment_status: order.payment_status, updated_at: new Date().toISOString() }).eq("id", order.id).eq("payment_status", "processing");
      console.error("FedaPay order retry network failure:", error);
      throw new Error("Connexion au prestataire indisponible. Réessayez sans créer une nouvelle commande.");
    }
    const txJson = await txResponse.json().catch(() => ({})) as Record<string, any>;
    const transactionId = txJson["v1/transaction"]?.id ?? txJson.transaction?.id ?? txJson.id;
    if (!txResponse.ok || !transactionId) {
      await db.from("orders").update({ payment_status: order.payment_status, updated_at: new Date().toISOString() }).eq("id", order.id).eq("payment_status", "processing");
      console.error("FedaPay order retry failed:", txJson.message ?? txJson.errors);
      throw new Error("Le prestataire n'a pas pu relancer le paiement Mobile Money.");
    }
    const { error: referenceError } = await db.from("orders").update({
      payment_reference: String(transactionId), updated_at: new Date().toISOString(),
    }).eq("id", order.id).eq("tracking_token", data.trackingToken).eq("payment_status", "processing");
    if (referenceError) {
      await db.from("orders").update({ payment_status: "review", updated_at: new Date().toISOString() }).eq("id", order.id).eq("payment_status", "processing");
      console.error("FedaPay transaction created but its reference could not be saved:", referenceError);
      throw new Error("La transaction a été créée mais sa référence nécessite une vérification. Contactez le support avant de réessayer.");
    }
    let tokenResponse: Response;
    try {
      tokenResponse = await fetch(base + "/v1/transactions/" + transactionId + "/token", {
        method: "POST", headers: { Authorization: "Bearer " + fedapayKey, "Content-Type": "application/json" },
      });
    } catch (error) {
      await db.from("orders").update({ payment_status: order.payment_status, updated_at: new Date().toISOString() }).eq("id", order.id).eq("payment_status", "processing");
      console.error("FedaPay token network failure:", error);
      throw new Error("Lien de paiement temporairement indisponible. Réessayez depuis cette page.");
    }
    const tokenJson = await tokenResponse.json().catch(() => ({})) as { url?: string; token?: string };
    const checkoutUrl = tokenJson.url ?? (tokenJson.token ? base.replace("api", "process") + "/" + tokenJson.token : null);
    if (!tokenResponse.ok || !checkoutUrl) {
      await db.from("orders").update({ payment_status: order.payment_status, updated_at: new Date().toISOString() }).eq("id", order.id).eq("payment_status", "processing");
      throw new Error("Lien de paiement Mobile Money indisponible.");
    }
    const { data: saved, error: updateError } = await db.from("orders").update({
      payment_status: "unpaid", payment_reference: String(transactionId), updated_at: new Date().toISOString(),
    }).eq("id", order.id).eq("tracking_token", data.trackingToken).eq("payment_status", "processing").select("id").maybeSingle();
    if (updateError) throw new Error("La commande n'a pas pu être actualisée après la création du paiement.");
    if (!saved) return { status: "pending" as const };
    return { status: "redirect" as const, url: checkoutUrl };
  });

/**
 * Create and settle a point-of-sale order atomically from a trusted server context.
 * This prevents the browser from editing payment_status, totals, or payment references directly.
 */
export const createPosOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    slug: z.string().min(1).max(120),
    table: z.string().trim().max(40).optional().default(""),
    items: z.array(ItemSchema).min(1),
    paymentMethod: z.enum(["cash", "mobile_money", "card", "transfer"]),
    cashReceived: z.number().nonnegative().optional(),
    paymentReference: z.string().trim().max(120).optional().default(""),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", {
      _tenant: data.tenantId, _perm: "orders.manage",
    });
    if (!allowed) throw new Error("forbidden");
    const { data: tenant, error: tenantError } = await db.from("tenants")
      .select("id, slug, name, sector, status").eq("id", data.tenantId).maybeSingle();
    if (tenantError || !tenant || tenant.slug !== data.slug || tenant.status !== "active" || tenant.sector !== "restaurant") {
      throw new Error("Établissement introuvable ou accès non autorisé.");
    }
    const itemIds = [...new Set(data.items.map((item) => item.item_id))];
    const { data: menuItems, error: menuError } = await db.from("menu_items")
      .select("id, price, available").eq("tenant_id", tenant.id).in("id", itemIds);
    if (menuError || !menuItems || menuItems.length !== itemIds.length || menuItems.some((item) => !item.available)) {
      throw new Error("Un ou plusieurs articles ne sont plus disponibles. Actualisez la carte et réessayez.");
    }
    const prices = new Map<string, number>(menuItems.map((item) => [item.id, Number(item.price)] as const));
    const expectedTotal = data.items.reduce((sum, item) => sum + (prices.get(item.item_id) ?? 0) * item.qty, 0);
    if (data.paymentMethod === "cash" && (!Number.isFinite(data.cashReceived) || Number(data.cashReceived) < expectedTotal)) {
      throw new Error("Le montant reçu doit être supérieur ou égal au total de la commande.");
    }

    const { data: placed, error: placeError } = await db.rpc("place_order", {
      p_slug: tenant.slug,
      p_type: "dine_in",
      p_name: data.table ? "Table " + data.table : "Salle",
      p_phone: "table-" + (data.table || "salle"),
      p_email: "",
      p_address: "",
      p_lat: null,
      p_lng: null,
      p_zone: null,
      p_table: data.table,
      p_notes: "",
      p_items: data.items,
      p_promo: "",
    });
    if (placeError || !placed) {
      console.error("POS place_order failed:", placeError);
      throw new Error("Impossible d'enregistrer la commande en salle.");
    }
    const order = placed as { order_id: string; number: number; total: number };
    const { error: paymentError } = await db.from("orders").update({
      payment_method: data.paymentMethod,
      payment_status: "paid",
      payment_mode: "direct",
      payment_reference: data.paymentReference.trim() || null,
      commission_rate: 0,
      commission_amount: 0,
      net_amount: Number(order.total),
      source: "pos",
      updated_at: new Date().toISOString(),
    }).eq("id", order.order_id).eq("tenant_id", data.tenantId).eq("payment_status", "unpaid");
    if (paymentError) {
      console.error("POS payment recording failed:", paymentError);
      throw new Error("La commande est créée, mais l'encaissement n'a pas pu être confirmé. Vérifiez la liste des commandes.");
    }
    return { ok: true as const, number: order.number, total: Number(order.total) };
  });

/**
 * Confirm an offline payment only for a member who can manage orders in this tenant.
 * The tracking token alone can never mark a cash payment as received.
 */
export const markOrderPaymentReceived = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(), orderId: z.string().uuid(), reference: z.string().trim().max(120).optional().default(""),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "orders.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: order, error: orderError } = await db.from("orders")
      .select("id, tenant_id, number, payment_method, payment_status, status")
      .eq("id", data.orderId).eq("tenant_id", data.tenantId).maybeSingle();
    if (orderError || !order) throw new Error("Commande introuvable.");
    if (order.status === "cancelled") throw new Error("Une commande annulée ne peut pas être encaissée.");
    if (order.payment_status === "paid") return { status: "paid" as const };
    if (!["cash", "transfer"].includes(order.payment_method ?? "")) throw new Error("Seuls les paiements en espèces ou par virement peuvent être confirmés manuellement.");
    const { error } = await db.from("orders").update({
      payment_status: "paid", payment_reference: data.reference.trim() || ("offline_" + order.id), updated_at: new Date().toISOString(),
    }).eq("id", order.id).eq("tenant_id", data.tenantId).neq("payment_status", "paid");
    if (error) { console.error("Confirmation de paiement comptoir échouée:", error); throw new Error("L'encaissement n'a pas pu être enregistré."); }
    return { status: "paid" as const };
  });

/**
 * Nettoyage immédiat d'une commande annulée lors du checkout en ligne
 */
export const cancelPendingOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ orderId: z.string().uuid(), trackingToken: z.string().min(16).max(200) }).parse(d)
  )
  .handler(async ({ data }) => {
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
    if (!isTrustedPushEndpoint(data.endpoint)) return { ok: false };
    const { data: order } = await db.from("orders").select("id")
      .eq("tracking_token", data.trackingToken).maybeSingle();
    if (!order) return { ok: false };
    const { error } = await db.from("order_push_subscriptions").delete()
      .eq("order_id", order.id).eq("endpoint", data.endpoint);
    if (error) throw new Error("Impossible de désactiver les notifications.");
    return { ok: true };
  });
