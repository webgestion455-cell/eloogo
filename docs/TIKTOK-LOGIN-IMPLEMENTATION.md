# ElooGo — TikTok Login implementation

## Current production failure

Supabase Auth logs show:
`custom provider custom:tiktok-login not found` (HTTP 400, `validation_failed`).
The frontend currently calls `supabase.auth.signInWithOAuth({ provider: "custom:tiktok-login" })` from `src/routes/auth.tsx`.

## Do not activate a guessed generic provider

TikTok Login Kit Web requires the authorization request parameter `client_key`. Supabase's generic custom OAuth2 provider reserves and manages `client_id`, `redirect_uri`, `response_type`, `state` and PKCE parameters. TikTok's token and user-info responses also use TikTok-specific response envelopes. Therefore a generic Supabase custom OAuth2 provider must not be assumed compatible without proving the request and response mapping. A form filled with guessed endpoints can leave production login broken.

## Required implementation

Implement a dedicated server-side TikTok login adapter and replace the current direct custom-provider call:

1. Start endpoint creates a cryptographically random, single-use state, stores only its hash with a short expiry, and redirects to:
   `https://www.tiktok.com/v2/auth/authorize/?client_key=...&response_type=code&scope=user.info.basic&redirect_uri=...&state=...`
2. Callback validates and consumes state exactly once, handles TikTok denial/error responses, and exchanges the authorization code server-side using the TikTok v2 token endpoint and the existing Worker secret. Never expose the client secret or access token to browser code.
3. Fetch the TikTok basic profile server-side and use the stable TikTok `open_id` as the external identity key. Validate all provider responses and reject missing/invalid identifiers.
4. Resolve or create the ElooGo user through a trusted server-side identity mapping. Do not fabricate an email address, do not silently merge accounts by display name, and do not create a session from an unverified callback.
5. Establish a normal Supabase Auth session for the browser using a supported, secure server-side flow. Preserve the existing staff-account routing, safe `next` handling, and the existing social-email OTP gate where applicable.
6. Add CSRF, replay, expiry, rate-limit, and error handling. Never log authorization codes, client secrets, access tokens, refresh tokens, or magic-link token hashes.
7. Add automated tests for state mismatch/replay/expiry, TikTok denial, token endpoint failure, missing open_id, first-time user, returning user, and account collision.
8. Verify a real end-to-end production login before declaring the issue fixed.

## Existing code to reuse

- `src/routes/auth.tsx`: current login UI and routing.
- `src/routes/api/social.tsx`: existing TikTok OAuth implementation is for connecting a social account to an already authenticated tenant. It is NOT the ElooGo login flow and must not be reused as-is for login.
- Cloudflare Worker: `eloogo` (Worker, not Pages).
- Supabase project: `oibvuplacrxpycqcfwmy`.

## Credentials

Existing Worker variable: `TIKTOK_CLIENT_KEY=aws9x9yo263wj8bd`.
The TikTok client secret is already stored as a Worker secret; keep it server-side. Do not copy secrets into Git, source files, issue comments, or logs.

## Acceptance criteria

The production Auth logs no longer show `custom provider custom:tiktok-login not found`; clicking TikTok on `https://eloogo.app/auth` completes authorization and returns a valid ElooGo session for both first-time and returning users. If the identity/session bridge is not safely implemented and tested, do not deploy or claim completion.
