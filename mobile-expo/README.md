# ElooGo Mobile (React Native + Expo)

The native Expo application lives in `artifacts/eloogo-mobile`. The existing Flutter application in the repository's `mobile/` directory is intentionally preserved.

## Workspace setup

Use Node.js 24 and pnpm 12.18.0.

```bash
cd mobile-expo
pnpm install --frozen-lockfile
cd artifacts/eloogo-mobile
pnpm exec expo config --type public
pnpm run typecheck
pnpm exec expo install --check
```

After adding or changing a dependency, update and commit the workspace lockfile from `mobile-expo/`:

```bash
pnpm install --lockfile-only
pnpm install --frozen-lockfile
```

## EAS builds

The EAS project is `@eloogo/eloogo-mobile` (project ID is stored in `app.json`).

```bash
# Internal test APK
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile preview

# Signed production APK for direct distribution
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile production-apk

# Signed Android App Bundle for Google Play
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile production
```

Use the existing EAS-managed Android signing credentials. Never regenerate or replace them without a documented recovery plan. Do not commit keystores, passwords, service-role keys, Cloudflare tokens, or private credentials.

## Integration status

Implemented in the current source: Supabase email/password authentication, account creation, OTP recovery UI, persistent native session storage, workspace listing, role/permission lookup, notifications, records, conversation listing, and text message send/read.

Still requiring implementation and/or end-to-end verification before a production release:
- Supabase email recovery template must deliver the OTP token expected by the app.
- Google OAuth redirect and provider configuration.
- Realtime subscriptions (the current message and conversation screens use periodic refetch).
- Android push notification registration and foreground/background/terminated delivery.
- Message attachments, image/document upload and secure download.
- Full offline queue and conflict-safe resynchronization.
- Full role/permission coverage against real accounts and every tenant sector.
- Device-level regression tests and production APK installation verification.

Do not describe the above outstanding items as production-ready. No database migration or RLS policy weakening is part of this integration.
