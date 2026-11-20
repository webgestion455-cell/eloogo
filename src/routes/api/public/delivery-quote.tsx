import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { guardPublicSubmission } from "@/lib/public-abuse-protection.server";
import { quoteSmartDelivery } from "@/lib/server/smart-delivery-engine";

const Input = z.object({
  slug: z.string().trim().min(1).max(60),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  address: z.string().trim().min(3).max(250).optional(),
  subtotal: z.number().finite().min(0).max(1_000_000_000),
}).refine((value) => (value.latitude != null && value.longitude != null) || Boolean(value.address), {
  message: "A destination address or coordinate pair is required.",
});

export const Route = createFileRoute("/api/public/delivery-quote")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let input: z.infer<typeof Input>;
        try {
          input = Input.parse(await request.json());
        } catch {
          return Response.json({ error: "invalid_delivery_quote_request" }, { status: 400 });
        }

        const { data: tenant, error } = await supabaseAdmin.from("tenants")
          .select("id,status,sector").eq("slug", input.slug.toLowerCase()).maybeSingle();
        if (error || !tenant || tenant.status !== "active" || !["restaurant", "commerce"].includes(tenant.sector)) {
          return Response.json({ error: "delivery_business_unavailable" }, { status: 404 });
        }

        try {
          await guardPublicSubmission({
            tenantId: tenant.id,
            action: "delivery_quote",
            ipLimit: 12,
            tenantLimit: 80,
            windowSeconds: 300,
          });
          const quote = await quoteSmartDelivery(input);
          return Response.json(quote, {
            headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
          });
        } catch (error) {
          const code = error instanceof Error ? error.message : "delivery_quote_failed";
          const status = code === "delivery_destination_outside_zone" || code === "delivery_minimum_order_not_met"
            || code === "delivery_country_distance_limit_exceeded" ? 422
            : code === "smart_delivery_not_ready" || code === "routing_provider_not_configured"
              || code === "routing_provider_disabled" || code === "delivery_country_disabled" ? 503
              : code === "delivery_pricing_not_configured" || code === "delivery_pricing_limits_invalid" || code === "delivery_economic_data_stale" ? 409
              : 502;
          return Response.json({ error: code }, {
            status,
            headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
          });
        }
      },
    },
  },
});
