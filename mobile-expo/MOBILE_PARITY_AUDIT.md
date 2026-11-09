# ElooGo Mobile — audit de parité et état de livraison

Dernière mise à jour : 9 novembre 2026

## Architecture conservée

- Application native React Native + Expo, dans `mobile-expo/artifacts/eloogo-mobile`.
- Projet Expo existant : `@eloogo/eloogo-mobile`.
- Authentification et données partagées avec le SaaS via Supabase ; aucune base mobile parallèle.
- Sessions natives conservées dans SecureStore.
- Permissions résolues par la fonction Supabase existante `my_permissions`.
- Messagerie et notifications synchronisées avec les tables SaaS existantes et Supabase Realtime.
- Aucune clé service_role ou secret Cloudflare dans le bundle mobile.

## Corrections et ajouts réalisés sur la branche `mobile/production-hardening`

- En-tête du tableau de bord placé hors du ScrollView ; il reste visible pendant le défilement.
- Largeur de contenu plafonnée et marges adaptées aux écrans étroits et aux tablettes.
- Navigation des notifications par `action_url`, avec validation des destinations internes.
- Conservation du contexte de l'espace professionnel lors de l'ouverture d'une conversation depuis une notification.
- Actualisation Realtime de la liste des conversations.
- Permissions mobiles alignées sur `my_permissions`.
- Bouton Google avec le logo multicolore sur web et mobile.
- Envoi mobile de pièces jointes (images, audio et documents courants), avec URL signée, vérification d'accès et limite de 5 Mo.
- Extension du même format de pièces jointes côté web.
- Enregistrement des jetons Expo natifs dans `expo_push_subscriptions`, table séparée protégée par RLS.
- Fonction de distribution des notifications étendue aux jetons Expo.
- Page de téléchargement `/download` créée ; elle lit le manifeste de publication R2 et ne propose pas de faux lien si aucun APK stable n'est publié.
- Contrôle TypeScript exécuté automatiquement pendant EAS Build.

## Vérifications effectuées

- RLS activée sur les tables de conversations, participants, messages et notifications.
- Nouvelle table `expo_push_subscriptions` : RLS activée, politique limitée au propriétaire du jeton et aux membres du tenant.
- Bucket Supabase `media` privé ; téléversement par URL signée via fonction Edge authentifiée.
- Fonction Edge `mobile-message-media` déployée avec vérification JWT.
- Fonction Edge `eloogo-notification-dispatch` étendue pour les notifications Expo.
- Contrôle TypeScript de la branche : réussi.
- Build Cloudflare Pages de prévisualisation de la branche : réussi.

## Points restant à valider ou à développer avant de déclarer la parité complète

- Vérifier et, si nécessaire, configurer les identifiants Firebase/FCM V1 dans EAS ; tester une notification réelle application ouverte, en arrière-plan et arrêtée.
- Tester sur appareil Android réel l'envoi et l'ouverture des images, fichiers audio et documents, ainsi que les conversations de plusieurs espaces.
- Construire et tester l'APK final et l'AAB.
- Publier les artefacts stables dans Cloudflare R2, écrire le manifeste `latest.json`, puis publier `eloogo.app/download`.
- Vérifier la procédure de mise à jour OTA et la conservation de la signature Android.
- Compléter les écrans natifs métier propres aux six secteurs ; les listes génériques d'espaces et de dossiers ne constituent pas encore la parité fonctionnelle avec tous les backoffices web.
- Ajouter les fonctions natives de gestion des membres, rôles et invitations si elles sont utilisées dans le SaaS.
- Compléter les préférences du compte, la gestion des langues, des sessions/appareils et la synchronisation hors ligne.
- Effectuer une matrice de tests de mise en page sur plusieurs dimensions, densités et versions Android.
- Publier sur Palmstore uniquement après validation de son processus de distribution.

Aucune fonctionnalité figurant dans la section « Points restant » n'est déclarée terminée ou testée par ce document.
