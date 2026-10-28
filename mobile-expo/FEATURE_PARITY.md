# ElooGo Mobile — React Native / Expo

Cette matrice est volontairement conservatrice : un écran n'est considéré comme fonctionnel que lorsque son parcours et ses droits sont validés avec les données réelles.

| Domaine | État initial | Limites à traiter avant publication |
|---|---|---|
| Authentification e-mail / mot de passe | Implémenté dans le code | Test de bout en bout avec le projet Supabase et configuration d'environnement requise |
| Création de compte | Implémenté dans le code | Confirmation e-mail dépendante des réglages Supabase Auth existants |
| Réinitialisation du mot de passe | Écran et lien natif implémentés | Autoriser `app.eloogo://reset-password` dans Supabase Auth puis tester sur appareil |
| Session persistante | Stockage sécurisé Expo SecureStore | Test réel de renouvellement de session sur Android requis |
| Espaces et rôles | Lecture des tables `tenant_members` et `tenants` | Confirmer relation PostgREST et RLS sur comptes de test à rôles différents |
| Notifications personnelles | Liste et marquage comme lu via `notifications` | Valider les politiques RLS et l'action de navigation par notification |
| Profil / déconnexion | Implémenté dans le code | Vérification appareil requise |
| Restaurant, école, clinique, hôtel, construction, commerce | Pas encore de parité métier complète | Implémenter chaque parcours à partir des schémas, permissions et API vérifiés |
| Messagerie professionnelle | Non exposée dans cette première tranche | Reprendre après audit des règles RLS et des contrats des tables de conversations |
| Paiements, abonnement et fonctions d'administration | Non exposés dans cette première tranche | Ne pas activer sans validation des API et autorisations serveur |
| APK de test / AAB Play | Profils EAS configurés | Compte Expo, exécution EAS et validation sur appareil nécessaires |
| Publication Google Play | Non effectuée | Aucun déploiement/publication sans accord explicite |

## Sécurité
- Clé publishable uniquement côté mobile.
- Aucune migration de schéma ni changement de politiques RLS dans cette tranche.
- L'interface n'est pas une frontière d'autorisation : les politiques serveur restent obligatoires.
- L'application Flutter dans `../mobile` est conservée.
