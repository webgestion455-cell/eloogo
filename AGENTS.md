<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Tenant isolation lives in the database: every tenant table has RLS via `is_tenant_member` / `has_tenant_permission`; never rely on UI checks alone.
- Sector RBAC permissions are rows in `role_permissions` (owner = all); add a sector by seeding its roles there and in `src/modules/registry.ts`.
- Public visitors (orders, reservations, reviews, tracking, public site) go only through SECURITY DEFINER RPCs that validate input and recompute prices server-side.
- Public site content is draft/published JSON on `sites`; only `publish_site` copies draft to published and snapshots `site_versions`, so edits never break the live site.
- Site templates are data in `src/modules/sites/templates.ts` rendered by shared section renderers; never hand-code a site per tenant.
- Navigation comes from module registry `NAV` filtered by enabled modules + permissions, so modules can be toggled per tenant.
- Live maps use Leaflet + OpenStreetMap loaded client-side only (Google Maps connector was declined).
- tsconfig strict extras (exactOptionalPropertyTypes, noUncheckedIndexedAccess, etc.) are relaxed to keep velocity; `strict` stays on.
- Non-restaurant sector modules, CRM and CMS are config-driven record kinds (`src/modules/kinds.ts`) stored in the `records` table with permission `rec.<kind>`; add a feature by adding a kind, not a new table/screen.
- Public visitor requests from tenant sites go through the `submit_request` RPC only.
- Uploaded images go to private bucket `media/<tenant_id>/...` and are served via `/api/public/media/*`, because public buckets are blocked in this workspace.
- Subscription payments use Stripe Checkout via `src/lib/payments.functions.ts` + `/api/public/stripe-webhook` (idempotent via `payment_events`); without STRIPE_SECRET_KEY they report "not configured", never simulate.
- Tenant public sites are multi-page: home `/s/$slug`, each visible section is a page `/s/$slug/$sectionId`.
- Theme (light/dark/system) is a `.dark` class set by an inline script in `__root`; maintenance mode is `platform_settings` checked by `MaintenanceGate`.
- Plan prices are per region in `plan_prices` (africa/europe/north_america/world); region guessed client-side from time zone in `src/lib/pricing.ts`; checkout amounts are always read server-side.
- Alternative subscription payments (PayPal capture at `/api/public/paypal-return`, FedaPay webhook) activate one paid period via `activate-plan.server.ts`, idempotent through `payment_events`.
- Two-step sign-in uses built-in TOTP factors enforced by `MfaGate` around protected layouts; devices are self-registered rows in `user_devices`.
- Custom domains live in `domains`; verification checks TXT `_eloogo` + A record via DNS-over-HTTPS; purchase requires registrar keys, otherwise "not_configured".
- Transactional email goes through Resend in `src/lib/email.functions.ts`; recipients are resolved server-side and nothing is sent without RESEND_API_KEY.
- Plan features live in `plans.features` and are mirrored in `src/lib/plan-features.ts`; the dashboard locks pages via `PAGE_FEATURE`, and DB triggers enforce user/domain limits through `tenant_features()` (trial counts as paid until expiry).
- Tenant suspension is `tenants.status`; a trigger blocks new writes and `get_public_site` hides suspended sites; Super Admin actions are SECURITY DEFINER `admin_*` RPCs logged to `platform_audit_logs` (user bans via a server fn using the admin client).
- Sign-up email verification uses 4-digit codes from `src/lib/otp.functions.ts` (hashed in service-only `email_otps`, sent via Resend from no-reply@); without RESEND_API_KEY it falls back to the standard confirmation link.
- Notification content localization and safe action paths stay in `notification-email-content.ts`; the public template facade applies branding without changing event behavior.
