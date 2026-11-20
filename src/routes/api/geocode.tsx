import { createFileRoute } from "@tanstack/react-router";

const ALLOWED_COUNTRY_CODE = /^[A-Z]{2}$/;
const ALLOWED_LANGUAGE = /^[a-z]{2}$/;

export const Route = createFileRoute("/api/geocode")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const incoming = new URL(request.url);
        const query = (incoming.searchParams.get("q") || "").trim().replace(/\\s+/g, " ");
        const countryCode = (incoming.searchParams.get("countrycode") || "").trim().toUpperCase();
        const requestedLanguage = (incoming.searchParams.get("lang") || "fr").trim().toLowerCase();

        if (query.length < 3 || query.length > 180) {
          return Response.json({ error: "invalid_query", features: [] }, { status: 400 });
        }

        const endpoint = new URL("https://photon.komoot.io/api/");
        endpoint.searchParams.set("q", query);
        endpoint.searchParams.set("limit", "7");
        if (ALLOWED_COUNTRY_CODE.test(countryCode)) {
          endpoint.searchParams.set("countrycode", countryCode);
        }
        if (ALLOWED_LANGUAGE.test(requestedLanguage)) {
          endpoint.searchParams.set("lang", requestedLanguage);
        }

        try {
          const upstream = await fetch(endpoint.toString(), {
            headers: {
              Accept: "application/geo+json, application/json",
              "User-Agent": "ElooGo/1.0 (https://eloogo.app)",
            },
            signal: AbortSignal.timeout(7000),
          });

          if (!upstream.ok) {
            return Response.json(
              { error: "geocoding_provider_unavailable", features: [] },
              { status: 502, headers: { "Cache-Control": "no-store" } },
            );
          }

          const payload = await upstream.json() as { features?: unknown[] };
          if (!payload || !Array.isArray(payload.features)) {
            return Response.json(
              { error: "invalid_geocoding_response", features: [] },
              { status: 502, headers: { "Cache-Control": "no-store" } },
            );
          }

          return Response.json(payload, {
            headers: {
              "Cache-Control": "public, max-age=20, stale-while-revalidate=60",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch {
          return Response.json(
            { error: "geocoding_provider_unavailable", features: [] },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
