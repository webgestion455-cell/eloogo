# ElooGo Smart Delivery

## Scope implemented in this branch

- Tenant-scoped delivery profiles and asynchronous initialization for active Commerce and Restaurant tenants.
- Photon / OpenStreetMap geocoding of the establishment address.
- GraphHopper GeoJSON isochrones (5/10/15-minute bands by default, with 20/30-minute country tiers) and road routing.
- Server-side delivery quotes with point-in-polygon coverage checks, distance/time pricing, merchant minimum/maximum fees, free-delivery thresholds and country caps.
- Optional fuel-price observation input with source URL, currency, observation date, freshness and optional confidence. Fuel-based pricing is refused when the observation is stale or its currency does not match the tenant.
- Retry-safe background jobs, abandoned-job recovery and weekly coverage refresh in automatic mode.
- Quote-bound checkout. The browser never supplies the accepted fee; the order RPC loads the quote, validates the cart subtotal, consumes the quote once and stores an immutable delivery snapshot.
- Merchant pricing modes: automatic, semi-automatic (pending configuration requires approval) and manual.
- Merchant coverage map with generated polygons and recent delivery destination pins. Road routes are calculated for each checkout quote but are not persisted as provider geometry.
- Superadmin controls for GraphHopper availability, country limits and sourced economic observations.
- Additive Supabase migrations; existing manual delivery zones remain available while Smart Delivery is not ready.

## Cloudflare Worker secret

Set this secret in the Cloudflare Worker environment:

- `GRAPHHOPPER_API_KEY`: GraphHopper Directions API key with the Isochrone API and the vehicle profiles that the business intends to use.

The default vehicle is `car`. The default country coverage is 15 minutes (5/10/15-minute bands). Superadmins can select 20 or 30 minutes per country only when the corresponding GraphHopper plan is active. GraphHopper Free is non-commercial by default; production commercial use requires prior approval and the Free tier does not include the Isochrone API; the paid Basic plan includes 15-minute isochrones. `scooter` is offered in the merchant selector and requires a paid plan/profile that supports it. Do not silently fall back from scooter to car: that would produce a misleading route.

The public GraphHopper pricing page currently lists Basic at €69/month (5,000 credits/day, 15-minute isochrones), Standard at €199/month (15,000 credits/day, 20 minutes) and Premium at €479/month (50,000 credits/day, 30 minutes), before VAT. Recheck the provider pricing and credit estimator before committing to a plan.\n\nNo raw GraphHopper road-route geometry is server-cached; quotes retain only the distance, duration and accepted price needed for the order snapshot. The generated isochrone polygons are stored as tenant delivery-zone configuration. Obtain written provider confirmation for this SaaS use before production, especially if the selected contract restricts proxying or persistence of derived API results.\n\nPhoton geocoding currently requires no ElooGo API key. Its public endpoint is rate-limited; production volume may require a commercial geocoding agreement or a self-hosted provider.

## Economic data

The schema and superadmin entry point support sourced observations. Merchant settings are saved through a permission-checked server RPC; semi-automatic pricing is held pending until approved. Fuel-based pricing expects:
- metric: `fuel_price_per_liter`
- unit: `currency/liter`
- currency matching the tenant currency
- an observation and recording date inside the configured freshness window
- an HTTPS source URL reviewed by a superadmin

Provider due diligence before automatic fuel-feed integration:
- [GlobalPetrolPrices API](https://www.globalpetrolprices.com/data_access.php) offers XML fuel-price feeds in local currency for 135 countries, but its terms require explicit permission before third parties redistribute its data. Do not ingest or expose this feed until ElooGo has a written licence.
- [TomTom Fuel Prices API](https://docs.tomtom.com/fuel-prices-api/documentation/product-information/introduction) advertises updates every ten minutes, but access requires a sales request and the product is automotive-only; country coverage must be checked before selection.

This branch does **not** yet fetch fuel prices automatically from a third-party feed. Superadmins can record a source-backed observation; the engine rejects stale observations. A production automated feed requires an account/API contract and its documented response format. No fuel prices are hard-coded or inferred.

## Coverage and data limitations

- The current routing adapter returns road routes and time-based isochrone polygons. It does not yet label every polygon with administrative neighbourhood names or municipal boundaries.
- Route duration is a routing estimate; this integration does not claim live traffic, live weather or live driver availability. Route response geometry is not server-cached; the map currently shows coverage polygons and destination pins, not turn-by-turn route lines.
- International service is limited by the country list currently present in ElooGo, the routing provider's actual map/profile coverage and the presence of country-specific economic observations.
- Fuel observations are source-backed manual entries in this branch. A scheduled automatic feed adapter is still required for unattended updates.

## Scheduling

The existing Cloudflare scheduled Worker invokes Smart Delivery maintenance on the repository's existing cron schedule. It claims up to eight jobs per run, retries transient failures, recovers jobs abandoned for more than 15 minutes, purges unused expired quotes, and queues weekly isochrone refreshes for automatic-mode tenants.

## Database migrations

Apply these migrations in order after reviewing/merging the branch:

1. `20261120170000_eloogo_smart_delivery_engine.sql`
2. `20261120171000_smart_delivery_refresh_triggers.sql`
3. `20261120172000_smart_delivery_superadmin_controls.sql`
4. `20261120173000_smart_delivery_semi_automatic_approval.sql`
5. `20261120175000_smart_delivery_settings_rpc.sql`

They were executed inside a transaction against the connected Supabase schema and rolled back successfully for syntax/dependency validation. They have **not** been applied to production.

## Validation status

- Supabase migration transaction: passed (all five migrations; rolled back, no production schema change).
- Unit tests added for geofencing, route-cost breakdown, price caps, free delivery, fuel observations and stale data.
- GitHub Actions CI was triggered by the pull request, but its runner failed before assigning a runner; the job has no steps and no logs. Therefore the unit test suite and production build have not been executed in CI.
- No production deployment has been performed from this branch.
