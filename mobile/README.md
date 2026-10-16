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


## État des modules mobiles

Les écrans actuels sont raccordés au backend réel et en lecture seule :
- Espaces et rôles déclarés via `tenant_members` et `tenants`.
- Dossiers/activités via `records`. Le filtrage de ces enregistrements est effectué par les politiques RLS et la permission `rec.<kind>`.
- Notifications personnelles d’un espace via `notifications`, avec marquage comme lu protégé par RLS.
- Commandes, réservations et articles du menu quand les modules correspondants sont activés. Ces écrans sont volontairement en lecture seule : les mutations métier doivent être reliées aux permissions et workflows serveur avant d’être exposées.

Le workflow Mobile CI compile désormais l’APK debug contre l’URL et la clé publique du projet ElooGo pour les tests internes. Cette clé est une clé publishable, pas un secret privilégié. L’APK debug n’est pas une version de publication.

## Identité Android stable\n\nL’identifiant Android prévu pour la première publication est `app.eloogo.mobile`. Le workflow configure cet identifiant avant compilation et aligne le package Kotlin de `MainActivity`. Il doit rester inchangé après publication pour préserver les mises à jour directes. L’APK de test précédent peut nécessiter une désinstallation car il était signé en debug et utilisait l’identifiant généré par l’ancien workflow.\n\n## Build Android release signé

Le workflow manuel `.github/workflows/mobile-release.yml` produit un APK release et un AAB signés lorsque les secrets de signature sont configurés dans GitHub Actions :
- `ANDROID_KEYSTORE_BASE64` : keystore encodé en Base64 ;
- `ANDROID_KEYSTORE_PASSWORD` ;
- `ANDROID_KEY_ALIAS` ;
- `ANDROID_KEY_PASSWORD`.

Ne commitez jamais le keystore, son mot de passe, une clé service_role ou une clé sb_secret. Conservez une sauvegarde hors ligne du keystore de publication. Sans ces secrets, la publication signée doit rester bloquée.


## Réinitialisation du mot de passe sur mobile

L’application utilise le lien natif `app.eloogo://reset-password`. Avant de tester ce parcours sur le projet Supabase de production, ajoute exactement cette URL à la liste des URL de redirection autorisées dans **Authentication → URL Configuration → Redirect URLs**. Cette configuration Auth n’est pas modifiée automatiquement par cette branche. Le workflow configure le schéma natif Android/iOS lors de la génération des projets de plateforme.
