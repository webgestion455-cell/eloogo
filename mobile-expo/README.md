# ElooGo Mobile — React Native + Expo

The native application remains in `mobile-expo/artifacts/eloogo-mobile`. It is the existing Expo project integrated with the ElooGo SaaS; it is not a WebView and does not use a separate database. The existing Flutter source under `mobile/` is preserved.

## Project and release identity

- Expo app: `@eloogo/eloogo-mobile`
- EAS project ID: `942a6c25-e021-4404-b068-b4a006d337e1`
- Android application ID: `app.eloogo.mobile`
- Node.js: `22.13.0`
- pnpm: `12.18.0`
- Android builder image: `ubuntu-22.04-jdk-17-ndk-r26b`

## EAS profiles

- `preview`: internal APK for QA.
- `production-apk`: signed APK for direct Android distribution; explicitly uses the EAS `production` environment.
- `production`: signed AAB for Google Play.

From `mobile-expo/artifacts/eloogo-mobile`:

```sh
eas build --platform android --profile preview
eas build --platform android --profile production-apk
eas build --platform android --profile production
```

The EAS pre-install hook installs pnpm 12.18.0, copies the workspace lockfile into the build workspace and reconciles the workspace dependencies. The post-install hook runs `pnpm run typecheck` before native compilation. When dependencies change, reconcile and commit the workspace lockfile before the next normal development cycle.

## Android signing and updates

- EAS-managed Android signing credentials are already associated with this project.
- Never clear, regenerate or replace the Android keystore during routine builds.
- Never commit keystores, passwords, service-role keys, Cloudflare API tokens or private credentials.
- Preserve the existing Android package identifier and the EAS remote version source.
- The production APK is for direct installation; the AAB is for Play Store publication and is not directly installable.

## SaaS integration

- Supabase project: `oibvuplacrxpycqcfwmy`.
- The app uses the existing Supabase Auth, Database, Storage, Realtime and Edge Functions.
- Mobile permissions are resolved by the existing `my_permissions` function.
- Native sessions use SecureStore.
- No service-role key is embedded in the mobile bundle.
- Message media uses the private `media` bucket and the authenticated `mobile-message-media` Edge Function.
- Native Expo push tokens are stored in the RLS-protected `expo_push_subscriptions` table.
- The existing notification dispatcher sends native push messages through Expo Push Service.

## Android push prerequisites

The Expo project must have Firebase Cloud Messaging (FCM) V1 credentials configured in EAS for Android push delivery. Keep the private Firebase service-account key in EAS credentials only; never add it to GitHub or the APK. Verify real delivery with the app foregrounded, backgrounded and terminated before declaring push notifications fully validated.

## Direct distribution

- R2 bucket: `eloogo-mobile-releases`
- Public R2 domain: `downloads.eloogo.app`
- Public download page: `https://eloogo.app/download`
- Release manifest: `https://downloads.eloogo.app/latest.json`

The release page only displays a download button when the manifest points to an HTTPS file on the official downloads domain. Publish only APK/AAB artifacts whose EAS build status is `FINISHED` and whose file objects are present in R2.

## Status and parity

See `MOBILE_PARITY_AUDIT.md` for the features integrated and the remaining parity work. In particular, native equivalents for all six sector-specific backoffices, full team/member administration, complete language/session preferences, offline queue/resynchronization, physical-device FCM validation and the complete device-size test matrix are not yet declared complete.
