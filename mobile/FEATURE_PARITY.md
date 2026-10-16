# ElooGo Mobile — matrice de parité fonctionnelle

Audit du code source Flutter présent dans `main` et des changements proposés dans la PR #82. Ce document distingue un écran qui existe d'un parcours métier réellement complet.

**Légende :** ✅ présent dans le périmètre actuel ; 🟡 partiel / configuration ou tests encore nécessaires ; ❌ pas encore implémenté comme parcours mobile complet.

## Capacités transversales

| Capacité du SaaS web | État mobile vérifié | Limite connue / suite requise |
|---|---|---|
| Connexion par e-mail / mot de passe | ✅ | Parcours Supabase Auth partagé ; tests de présentation ajoutés dans la PR #82. |
| Inscription par e-mail | ✅ | Confirmation e-mail dépend de la configuration Auth existante. |
| Réinitialisation du mot de passe | 🟡 | Écran et deep link présents ; l'URI `app.eloogo://reset-password` doit être autorisée dans Supabase Auth et testée sur appareil. |
| Connexion Google | 🟡 | Handoff OAuth Supabase ajouté dans la PR #82 ; nécessite l'allow-list de `app.eloogo://login-callback/`, le fournisseur Google actif et un test de retour sur Android réel. |
| Session persistante / déconnexion | ✅ | SDK officiel Supabase Flutter ; pas de système de compte parallèle. Le rafraîchissement réel doit encore être testé sur appareil. |
| Espaces auxquels l'utilisateur appartient | ✅ | Lecture des adhésions et tenants réels ; dépend de RLS et des données existantes. |
| Rôles, permissions et modules activés | 🟡 | Sert principalement à filtrer la navigation. Cela ne remplace pas les politiques RLS ni les vérifications serveur. |
| Onboarding première ouverture | 🟡 | Parcours animé en trois étapes ajouté dans la PR #82 ; validation widget CI en attente. |\n| Accueil, profil et navigation native | 🟡 | Interface native Flutter avec accueil et navigation ; l'expérience et la hiérarchie restent à étendre. |
| Dossiers génériques (`records`) | 🟡 | Liste et détail génériques ; modification limitée à certains champs et conditionnée par `rec.<kind>`. Ce n'est pas un formulaire complet pour chaque secteur. |
| Notifications | ✅ | Lecture filtrée par utilisateur et espace, marquage comme lu ; notifications push système non validées. |
| Messagerie d'espace | 🟡 | Écrans reliés aux tables de conversations ; parité complète des fonctions web et tests de livraison/réponse à confirmer. |
| Abonnement / factures | 🟡 | Consultation des abonnements et factures ; pas de parité complète du parcours de paiement ou de gestion de l'abonnement. |
| Tickets de support | 🟡 | Création et fil de discussion pour le propriétaire ; droits et réponses à tester avec différents rôles. |
| Gestion complète de l'entreprise / paramètres | ❌ | Pas encore une réplique native des pages de configuration, membres, rôles, permissions et réglages du web. |
| Administration globale ElooGo | ❌ | Pas d'espace d'administration de plateforme complet sur mobile. |
| Gestion de site public, thème et pages | ❌ | Pas de parcours mobile complet pour éditer et publier le site public d'une entreprise. |
| Paiements clients / checkout public | ❌ | Pas de parcours mobile complet et vérifié pour initier et confirmer les paiements clients. |

## Couverture des six secteurs

| Secteur | Ce qui est présent | Ce qui manque pour une vraie parité métier |
|---|---|---|
| Restaurant | 🟡 Liste des commandes, réservations et éléments de menu selon modules activés. | Parcours complets de traitement de commande/réservation, modifications, états, paiement, catalogue/menu et notifications opérationnelles à vérifier et compléter. |
| École | 🟡 Dossiers génériques si exposés par `records`. | Inscription publique, dossiers élèves, classes, présence, notes, paiements et communication métier intégrés nativement. |
| Clinique | 🟡 Dossiers génériques si exposés par `records`. | Parcours spécifiques patients, rendez-vous, suivi, documents et permissions de données sensibles à auditer avant implémentation. |
| Hôtel | 🟡 Dossiers génériques si exposés par `records`. | Disponibilités, réservations, chambres, check-in/check-out, facturation et opérations hôtelières. |
| Construction | 🟡 Dossiers génériques si exposés par `records`. | Projets/chantiers, tâches, équipes, avancement, devis et documents. |
| Commerce | 🟡 Dossiers et quelques modules communs selon la configuration. | Catalogue, stock, commandes complètes, caisse, paiements et parcours opérationnels spécifiques. |

## Distribution et validation

| Élément | État |
|---|---|
| Flutter natif, pas une WebView | ✅ |
| Identité de marque noire + rose et symbole vectoriel inspiré du logo web | 🟡 PR #82 ; tests CI en cours avant intégration. |
| Identifiant Android de publication | 🟡 `app.eloogo.mobile` configuré par script avant compilation ; le build doit confirmer la configuration. |\n| Splash natif Android / icônes adaptatives finalisées | 🟡 Configuration ajoutée dans la PR #82 à partir de `public/icon-512.png` ; la génération CI doit encore réussir et être inspectée sur appareil. |
| APK actuellement téléchargé | 🟡 Build **debug** ; taille publiée observée : 155 749 366 octets (~148,5 Mio). Ce n'est pas une release de production. |
| Signature de production existante | 🟡 À vérifier dans les secrets de signature GitHub / sauvegardes privées ; les secrets ne sont pas lisibles via les outils disponibles. |
| AAB signé prêt pour Play Console | ❌ Workflow préparé, mais il exige les secrets de signature et n'a pas fourni de preuve d'une release signée. |
| Téléchargement anonyme depuis eloogo.app | ❌ Le lien actuel pointe vers une release GitHub d'un dépôt privé ; un visiteur sans accès GitHub ne peut pas télécharger l'APK. Une destination publique contrôlée par ElooGo est nécessaire. |
| Google Play | ❌ Pas de preuve de fiche d'application ni de publication. |

## Principes de sécurité

- Toutes les requêtes mobiles utilisent la session de l'utilisateur et doivent rester soumises aux politiques RLS existantes.
- Les permissions affichées dans l'interface ne sont jamais une frontière de sécurité.
- Aucune clé `service_role` ou clé privilégiée ne doit être intégrée à l'application.
- Ne pas changer le package Android ni la clé de signature après publication sans stratégie de migration : cela peut empêcher la mise à jour directe chez les utilisateurs.
