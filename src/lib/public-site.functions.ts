import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { buildPublicRequestNotification } from "@/lib/public-request-notifications";
import { resolvePublicPaymentMethods } from "@/lib/public-payment-methods";
import { ensureCommerceProductsSection } from "@/modules/sites/commerce-catalog-integrity";
import { isPublicRequestAllowedForSector, isValidNightCount } from "@/lib/public-request-policy";
import { guardPublicSubmission } from "@/lib/public-abuse-protection.server";

function publicClient() {
  const url = process.env["SUPABASE_URL"]!;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export const getPublicSite = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data }) => {
    const { data: site, error } = await publicClient().rpc("get_public_site", { p_slug: data.slug });
    if (error) {
      console.error("get_public_site", error);
      throw new Error("public_site_unavailable");
    }
    if (!site) return null;

    const publicSite = site as unknown as PublicSite;
    if (!publicSite.tenant?.id) return publicSite;

    // A workspace in suspension or deletion grace period must never remain publicly reachable.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: tenantState, error: tenantStateError } = await supabaseAdmin
      .from("tenants")
      .select("status")
      .eq("id", publicSite.tenant.id)
      .maybeSingle();
    if (tenantStateError) {
      console.error("Unable to verify public tenant status:", tenantStateError);
      throw new Error("public_site_unavailable");
    }
    if (tenantState?.status !== "active") return null;

    if (["restaurant", "commerce"].includes(publicSite.tenant.sector)) {
      const { data: deliveryProfile, error: deliveryProfileError } = await (supabaseAdmin as any)
        .from("delivery_profiles")
        .select("status,management_mode,provider_status")
        .eq("tenant_id", publicSite.tenant.id)
        .maybeSingle();
      if (deliveryProfileError) {
        console.error("Unable to resolve public delivery readiness:", deliveryProfileError);
        throw new Error("public_site_unavailable");
      }
      publicSite.smart_delivery = deliveryProfile
        ? {
            status: String(deliveryProfile.status),
            management_mode: String(deliveryProfile.management_mode),
            provider_status: String(deliveryProfile.provider_status),
          }
        : null;
      if (deliveryProfile) {
        const { data: deliveryZones, error: deliveryZonesError } = await (supabaseAdmin as any)
          .from("delivery_zones")
          .select("id,name,fee,min_order,zone_kind,active")
          .eq("tenant_id", publicSite.tenant.id)
          .eq("active", true);
        if (deliveryZonesError) throw deliveryZonesError;
        publicSite.zones = (deliveryZones ?? [])
          .filter((zone: any) => deliveryProfile.status === "ready" ? zone.zone_kind === "isochrone" : zone.zone_kind !== "isochrone")
          .map((zone: any) => ({ id: zone.id, name: zone.name, fee: Number(zone.fee ?? 0), min_order: Number(zone.min_order ?? 0) }));
      }
    }

    // Filter the tenant's requested methods against real server-side gateway configuration.
    // The public client must never receive provider secrets, and the site must not offer a
    // method that startOrderCheckout will reject.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [{ data: tenantConfig, error: configError }, { data: secrets, error: secretsError }, { visibleMethods }] = await Promise.all([
        supabaseAdmin.from("tenants").select("settings").eq("id", publicSite.tenant.id).maybeSingle(),
        supabaseAdmin.from("tenant_payment_secrets").select("fedapay_secret_key, stripe_secret_key").eq("tenant_id", publicSite.tenant.id).maybeSingle(),
        import("@/lib/payment-visibility.server"),
      ]);
      if (configError) throw configError;
      if (secretsError) throw secretsError;

      const settings = (tenantConfig?.settings ?? {}) as Record<string, unknown>;
      const direct = settings.payment_collection_mode === "direct";
      const manualMobileMoneyConfigured = direct && typeof settings.direct_mobile_money_phone === "string" && settings.direct_mobile_money_phone.trim().length >= 6;
      const manualBankConfigured = direct && typeof settings.direct_bank_account === "string" && settings.direct_bank_account.trim().length >= 4;
      const visibility = await visibleMethods();
      publicSite.tenant.payment_methods = resolvePublicPaymentMethods({
        requestedMethods: publicSite.tenant.payment_methods,
        collectionMode: direct ? "direct" : "platform",
        platformVisible: { card: visibility.card, mobile_money: visibility.mobile_money },
        platformConfigured: {
          card: Boolean(process.env["STRIPE_SECRET_KEY"]),
          mobile_money: Boolean(process.env["FEDAPAY_SECRET_KEY"]),
        },
        tenantConfigured: {
          card: Boolean(secrets?.stripe_secret_key),
          mobile_money: Boolean(secrets?.fedapay_secret_key) || manualMobileMoneyConfigured,
        },
        hasBankDetails: manualBankConfigured,
      });
    } catch (paymentConfigError) {
      console.error("Unable to resolve public payment methods:", paymentConfigError);
      // Keep only manual options that do not depend on a gateway secret.
      publicSite.tenant.payment_methods = resolvePublicPaymentMethods({
        requestedMethods: publicSite.tenant.payment_methods,
        collectionMode: "direct",
        platformVisible: { card: false, mobile_money: false },
        platformConfigured: { card: false, mobile_money: false },
        tenantConfigured: { card: false, mobile_money: false },
        hasBankDetails: false,
      });
    }
    publicSite.content = ensureCommerceProductsSection(
      publicSite.content,
      publicSite.tenant.sector,
      publicSite.records ?? [],
    );
    return publicSite;
  });

/**
 * Validates and records a public contact, appointment, booking, or school pre-registration.
 * Uses a server-side client so the public form does not depend on anonymous table policies.
 */
export const submitPublicRequest = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    slug: z.string().trim().min(1).max(60),
    website: z.string().max(200).optional().default(""),
    kind: z.enum(["lead", "appointment", "booking", "student", "custom_order"]),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(6).max(30),
    email: z.string().trim().max(200).email().or(z.literal("")).optional(),
    message: z.string().max(2000).optional(),
    date: z.string().datetime().nullable().optional(),
    details: z.object({
      cycle: z.string().max(80).optional(), targetClass: z.string().max(100).optional(),
      birthDate: z.string().max(20).optional(), gender: z.string().max(20).optional(),
      parentName: z.string().max(100).optional(), address: z.string().max(250).optional(),
      previousSchool: z.string().max(200).optional(), notes: z.string().max(1000).optional(),
      room: z.string().max(100).optional(), nights: z.string().refine(isValidNightCount, "Le nombre de nuits doit être compris entre 1 et 365.").optional(),
      doctor: z.string().max(100).optional(), durationMinutes: z.enum(["15", "30", "45", "60", "90", "120"]).optional(),
      garmentType: z.enum(["Robe", "Ensemble", "Chemise", "Pantalon", "Costume", "Tenue traditionnelle", "Retouche", "Autre"]).optional(),
      fabric: z.string().max(120).optional(), collection: z.string().max(120).optional(), measurementRef: z.string().max(120).optional(),
    }).optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    if (data.website?.trim()) throw new Error("Impossible de valider cette demande.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const slug = data.slug.toLowerCase();
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from("tenants")
      .select("id, sector, status, email, name")
      .eq("slug", slug)
      .maybeSingle();
    if (tenantError) {
      console.error("submitPublicRequest tenant lookup:", tenantError);
      throw new Error("Impossible de vérifier l'établissement. Réessayez.");
    }
    if (!tenant || tenant.status !== "active") throw new Error("Cet établissement n'est pas disponible pour le moment.");

    await guardPublicSubmission({
      tenantId: tenant.id, action: "public_request", ipLimit: 10, tenantLimit: 45,
      windowSeconds: 600, honeypot: data.website,
    });

    if (!isPublicRequestAllowedForSector(tenant.sector, data.kind)) {
      throw new Error("Ce formulaire ne correspond pas au secteur de l'établissement.");
    }
    if (data.date && new Date(data.date).getTime() < Date.now() - 60 * 60 * 1000) {
      throw new Error("La date choisie doit être dans le futur.");
    }

    const { data: recentRequests, error: rateError } = await supabaseAdmin
      .from("records")
.select("data, kind")
      .eq("tenant_id", tenant.id)
      .gt("created_at", new Date(Date.now() - 60_000).toISOString())
      .limit(1000);
    if (rateError) {
      console.error("submitPublicRequest rate check:", rateError);
      throw new Error("Impossible de vérifier la demande. Réessayez.");
    }
    const recent = recentRequests ?? [];
    if (recent.length >= 30) throw new Error("Cet établissement reçoit beaucoup de demandes. Réessayez dans une minute.");
    const matchingPhoneRequests = recent.filter((row) => {
      const payload = row.data as Record<string, unknown> | null;
      const storedKind = data.kind === "student" ? "admission" : data.kind;
      return row.kind === storedKind && String(payload?.phone ?? "") === data.phone;
    }).length;
    if (matchingPhoneRequests >= 3) throw new Error("Trop de demandes en peu de temps. Réessayez dans une minute.");

    const requestData: Record<string, string | boolean> = {
      phone: data.phone,
      email: data.email ?? "",
      message: data.message ?? "",
      source: "site",
      notification_status: "pending",
      ...(data.details ? {
        cycle: data.details.cycle ?? "",
        requested_class: data.details.targetClass ?? "",
        birthdate: data.details.birthDate ?? "",
        gender: data.details.gender ?? "",
        parent: data.details.parentName ?? "",
        address: data.details.address ?? "",
        previous_school: data.details.previousSchool ?? "",
        notes: data.details.notes ?? "",
        room: data.details.room ?? "",
        nights: data.details.nights ?? "",
        doctor: data.details.doctor ?? "",
        duration_minutes: data.details.durationMinutes ?? "",
        pre_registration: data.kind === "student",
        ...(data.kind === "custom_order" ? {
          client: data.name,
          garment_type: data.details.garmentType ?? "",
          fabric: data.details.fabric ?? "",
          collection: data.details.collection ?? "",
          measurement_ref: data.details.measurementRef ?? "",
        } : {}),
      } : {}),
    };
    const { data: created, error: insertError } = await supabaseAdmin
      .from("records")
      .insert({
        tenant_id: tenant.id,
        // A pre-registration is an application, not yet an enrolled student.
        // Keep it separate so it cannot appear in attendance, grades or the parent portal.
        kind: data.kind === "student" ? "admission" : data.kind,
        title: data.kind === "custom_order" && data.details?.garmentType
          ? `${data.details.garmentType} — ${data.name}`.slice(0, 160)
          : data.name,
        status: data.kind === "custom_order" ? "nouvelle" : "nouveau",
        starts_at: data.date ?? null,
        data: requestData,
      })
      .select("id")
      .single();
    if (insertError || !created) {
      console.error("submitPublicRequest insert:", insertError);
      throw new Error("Le dossier n'a pas pu être enregistré. Veuillez réessayer.");
    }

    let notificationStatus = "no_recipient";
    const tenantEmail = String(tenant.email ?? "").trim();
    const resendKey = process.env["RESEND_API_KEY"];
    if (tenantEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tenantEmail) && resendKey) {
      const notification = buildPublicRequestNotification({
        companyName: String(tenant.name ?? "ElooGo"),
        slug,
        kind: data.kind,
        requestName: data.name,
        phone: data.phone,
        date: data.date ?? undefined,
      });
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: `${notification.senderName} <${process.env["EMAIL_FROM"] || "no-reply@eloogo.app"}>`,
            to: [tenantEmail],
            subject: notification.subject,
            html: notification.html,
          }),
          signal: AbortSignal.timeout(5000),
        });
        notificationStatus = response.ok ? "sent" : "failed";
        if (!response.ok) console.error("Public request email failed with status", response.status);
      } catch (error) {
        notificationStatus = "failed";
        console.error("Public request email could not be sent:", error);
      }
    } else if (!resendKey) {
      notificationStatus = "not_configured";
    }

    const { error: notificationUpdateError } = await supabaseAdmin
      .from("records")
      .update({
        data: {
          ...requestData,
          notification_status: notificationStatus,
          ...(notificationStatus === "sent" ? { notification_sent_at: new Date().toISOString() } : {}),
        },
      })
      .eq("id", created.id)
      .eq("tenant_id", tenant.id);
    if (notificationUpdateError) console.error("Could not store public request notification status:", notificationUpdateError);

    return { ok: true as const };
  });


export const submitPublicReview = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().min(1).max(60),
    author: z.string().trim().min(2).max(80),
    rating: z.number().int().min(1).max(5),
    comment: z.string().max(1000).default(""),
    website: z.string().max(200).optional().default(""),
  }).parse(input))
  .handler(async ({ data }) => {
    if (data.website?.trim()) throw new Error("Impossible d'envoyer cet avis.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: tenant, error } = await supabaseAdmin.from("tenants")
      .select("id,status").eq("slug", data.slug.toLowerCase()).maybeSingle();
    if (error || !tenant || tenant.status !== "active") throw new Error("Cet établissement n'est pas disponible.");
    await guardPublicSubmission({ tenantId: tenant.id, action: "review", ipLimit: 6, tenantLimit: 50, windowSeconds: 3600, honeypot: data.website });
    const { error: submitError } = await supabaseAdmin.rpc("submit_review", {
      p_slug: data.slug, p_author: data.author, p_rating: data.rating, p_comment: data.comment,
    });
    if (submitError) throw new Error("Impossible d'enregistrer cet avis. Réessayez plus tard.");
    return { ok: true as const };
  });

export const submitPublicRestaurantReservation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().min(1).max(60),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(6).max(30),
    email: z.string().trim().max(200).email().or(z.literal("")).default(""),
    party: z.number().int().min(1).max(50),
    startsAt: z.string().datetime(),
    notes: z.string().max(1000).default(""),
    website: z.string().max(200).optional().default(""),
  }).parse(input))
  .handler(async ({ data }) => {
    if (data.website?.trim()) throw new Error("Impossible d'enregistrer cette réservation.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: tenant, error } = await supabaseAdmin.from("tenants")
      .select("id,status,sector").eq("slug", data.slug.toLowerCase()).maybeSingle();
    if (error || !tenant || tenant.status !== "active" || tenant.sector !== "restaurant") {
      throw new Error("Ce restaurant n'est pas disponible.");
    }
    await guardPublicSubmission({ tenantId: tenant.id, action: "reservation", ipLimit: 5, tenantLimit: 35, windowSeconds: 900, honeypot: data.website });
    const { data: result, error: submitError } = await supabaseAdmin.rpc("create_reservation", {
      p_slug: data.slug, p_name: data.name, p_phone: data.phone, p_email: data.email,
      p_party: data.party, p_starts: data.startsAt, p_notes: data.notes,
    });
    if (submitError) throw new Error("Impossible d'enregistrer la réservation. Réessayez.");
    return result;
  });

export const listPublicSlugs = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await publicClient().rpc("list_public_slugs");
  return (data ?? []) as { slug: string; published_at: string }[];
});

export type PublicSite = {
  tenant: { id: string; slug: string; name: string; sector: string; currency: string; locale: string; phone?: string; email?: string; address?: string; city?: string; country?: string; accepts_delivery: boolean; accepts_takeaway: boolean; branding: boolean; payment_methods?: string[]; mobile_money_number?: string | null; bank_details?: string | null };
  template: string;
  content: import("@/modules/sites/templates").SiteContent;
  published_at: string;
  categories: { id: string; name: string }[];
  items: { id: string; category_id: string | null; name: string; description?: string; price: number; image_url?: string; allergens: string[] }[];
  zones: { id: string; name: string; fee: number; min_order: number }[];
  smart_delivery?: { status: string; management_mode: string; provider_status: string } | null;
  reviews: { author: string; rating: number; comment?: string }[];
  records?: { id: string; kind: string; title: string; status: string | null; amount: number | null; data: Record<string, string> }[];
};
