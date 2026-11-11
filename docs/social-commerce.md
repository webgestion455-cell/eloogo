# ElooGo Social Commerce

## Scope

This module connects each tenant's own social accounts to its ElooGo public storefront. Facebook Marketplace is explicitly out of scope for this phase.

Supported channels:
- Facebook Pages: Page posts with product links and supported media.
- Instagram professional accounts: feed photo/video publishing; feed captions do not make URLs clickable, so the product link must also be presented as a profile/bio destination where appropriate.
- TikTok: Content Posting API for photo/video posts. Direct public posting requires TikTok approval/audit; unaudited apps are restricted to private visibility.

Product orders and payments continue to happen on the tenant's existing ElooGo public website. No payment provider or checkout flow is replaced.

## Existing ElooGo architecture

- Tenant isolation is enforced by Supabase RLS and `has_tenant_permission(tenant_id, 'settings.manage')`.
- Product records are stored in `records` with `kind = 'product'`; public product pages are served under `/s/:slug/produit/:productId`.
- Tenant sites are published independently; social publishing must use the canonical public product URL.
- Server-side provider secrets must never be sent to the browser.
- Social account tokens are encrypted by the server before persistence.

## Required server secrets

Configure these as Cloudflare Pages/Workers environment secrets (not in GitHub, source code, or browser variables):

- `META_SOCIAL_APP_ID`
- `META_SOCIAL_APP_SECRET`
- `TIKTOK_CLIENT_KEY`
- `TIKTOK_CLIENT_SECRET`
- `SOCIAL_TOKEN_ENCRYPTION_KEY` (random 32-byte secret; keep stable or existing encrypted tokens become unreadable)

The existing Facebook sign-in provider configuration in Supabase is separate from these server-side publishing credentials. The existing login flow must remain unchanged.

## OAuth callback URLs

- Meta: `https://eloogo.app/api/social?callback=1`
- TikTok: `https://eloogo.app/api/social?callback=1`

Add the exact callback URL to each provider app's allowed redirect URI list. Add the required app domains and HTTPS website/privacy/deletion URLs in the respective developer consoles.

## Permissions and approval

Meta Facebook Page publishing generally requires `pages_show_list`, `pages_read_engagement`, and `pages_manage_posts`. Instagram publishing through the Facebook Login path also requires a linked Instagram Professional account and `instagram_basic` + `instagram_content_publish`. Advanced access and App Review are required before unrelated customer businesses can use restricted permissions.

TikTok requires a registered developer app with Content Posting API enabled, the `video.publish` scope, user authorization, and an audit before public visibility is available. Unaudited posting is private-only.

## Data model

- `tenant_social_accounts`: one tenant-owned connection per Facebook Page, linked Instagram Professional account, or TikTok profile. Tokens are encrypted application-side.
- `tenant_social_oauth_states`: short-lived, single-use OAuth CSRF state, accessible only to service role.
- `tenant_social_publications`: audit trail and idempotency for posts. Never stores provider access tokens.

## Rollout

1. Build and test OAuth and account discovery in a non-production branch.
2. Configure provider secrets and callback URLs.
3. Test with ElooGo-owned Facebook Page, Instagram Professional account, and TikTok account.
4. Complete Meta App Review and TikTok audit before enabling publishing for all tenants.
5. Deploy progressively after build, lint, tests, and tenant-isolation checks pass.

## Important channel behavior

- Facebook Page posts can carry clickable product links.
- Instagram feed caption URLs are not clickable. The UI must explain this and offer a profile-link workflow rather than promising a clickable feed link.
- TikTok captions should not be presented as clickable checkout links. The product URL can be used in the caption as text and the merchant can direct viewers to the profile link.
- Marketplace publishing is not implemented and must not be advertised as available.
