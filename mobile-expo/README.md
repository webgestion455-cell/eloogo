# ElooGo Mobile — React Native + Expo

Nouvelle application native distincte de l'application Flutter conservée dans `mobile/`. L'application web et son infrastructure ne sont pas modifiées par ce projet.

## Configuration

1. Installer Node.js LTS et Bun/npm.
2. Copier `.env.example` vers `.env`.
3. Renseigner uniquement l'URL Supabase et la clé **publishable** du projet ElooGo.
4. Depuis ce dossier : `npm install`, puis `npx expo start`.

Ne jamais embarquer de clé `service_role`, `sb_secret`, de jeton Cloudflare ou de secret serveur dans l'application.

## Tests et compilation

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `eas build --platform android --profile preview` : APK de test
- `eas build --platform android --profile production` : AAB de production

EAS requiert une connexion au compte Expo et une configuration des variables d'environnement. La signature Google Play doit être gérée de manière sécurisée par EAS; aucun contrat ni publication n'est effectué automatiquement.

## Périmètre initial

- Authentification Supabase e-mail/mot de passe, inscription, réinitialisation et persistance sécurisée de session.
- Lecture des espaces de l'utilisateur depuis `tenant_members` et `tenants`, selon les politiques RLS existantes.
- Navigation native, profil et notifications personnelles.
- Les modules métier ne sont activés qu'après vérification des autorisations et des contrats existants. L'application Flutter reste conservée jusqu'à validation et migration explicite.
