# ElooGo Mobile (Flutter)

Application Flutter native ElooGo. Elle réutilise le backend Supabase existant et ne crée pas de deuxième source de vérité.

## Première tranche livrée dans cette branche

- Connexion, création de compte et demande de réinitialisation du mot de passe via Supabase Auth.
- Session persistante gérée par le SDK officiel Supabase Flutter.
- Liste des espaces de l'utilisateur via les tables existantes tenant_members et tenants.
- Affichage du secteur, du rôle, du statut et des modules déclarés.
- Profil, déconnexion, états de chargement/erreur/vide et actualisation.
- Interface Material 3 pensée pour mobile.

Les écrans métier complets seront raccordés module par module après vérification des contrats d'accès existants et des règles RLS. Aucune donnée de démonstration n'est inventée et aucune autorisation serveur n'est contournée.

## Configuration locale

Depuis ce dossier :

    flutter create --platforms=android,ios --project-name=eloogo_mobile --org=app.eloogo .
    flutter pub get
    flutter run --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co --dart-define=SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_PUBLISHABLE_KEY

N'utiliser que l'URL du projet ElooGo et sa clé publique/publishable. Ne jamais embarquer une clé service_role ou sb_secret. Les paramètres sont transmis au build et ne sont pas enregistrés dans le dépôt.

## Vérifications

    dart format --output=none --set-exit-if-changed lib test
    flutter analyze
    flutter test
    flutter build apk --debug --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co --dart-define=SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_PUBLISHABLE_KEY

Le workflow GitHub Actions Mobile CI génère les projets de plateforme natifs manquants, analyse le code, exécute les tests et compile un APK Android debug. La signature de publication Android/iOS nécessite des identifiants de publication séparés.

## Organisation

- lib/app : démarrage et garde d'authentification.
- lib/core : configuration et thème.
- lib/features/auth : authentification.
- lib/features/workspaces : modèle et lecture des espaces.
- lib/features/home : accueil, espaces et profil.

## Sécurité multi-tenant

Le filtre user_id est une restriction supplémentaire côté client, jamais un remplacement des politiques RLS. Les données métier doivent rester autorisées par les politiques et contrôles du backend existant. Aucun secret privilégié n'est inclus.
