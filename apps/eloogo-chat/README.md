# ElooGo Chat — SaaS indépendant

Application indépendante publiée sur `chat.eloogo.app`, avec son propre projet Supabase (`aowzgerusqptpggfeyzz`). Elle ne redirige plus l'inscription ou la connexion vers ElooGo principal.

## Parcours livrés dans cette branche
- `auth.html` : inscription, connexion et demande de réinitialisation du mot de passe via Supabase Auth.
- `workspace.html` : création d'entreprise, isolation multi-tenant, personnalisation du nom/couleur/logo, paramètres de chat public et abonnements initiaux.
- `inbox.html` : boîte de réception des conversations client et messagerie interne d'équipe avec conversations de groupe, envoi et statut résolu.
- `customer.html` via `/c/:slug` : chat public mobile, sessions visiteurs à jeton aléatoire, historique et limitation de débit côté serveur.
- `invite.html` : acceptation d'invitation après connexion, vérification de l'adresse e-mail, expiration et rôle.
- `admin.html` : console réservée aux comptes explicitement inscrits dans `platform_admins`.
- Logo stocké dans un bucket privé, avec liens signés temporaires.
- Plans Starter/Pro/Business enregistrés en base ; les paiements récurrents ne sont pas encore branchés.

## Supabase
- Projet : `aowzgerusqptpggfeyzz` (région `eu-central-1`).
- Le client utilise uniquement une clé publishable publique. Aucune clé service-role n'est livrée au navigateur.
- Les tables exposées ont RLS activé ; les données internes de conversation sont limitées aux participants.
- Edge Functions : `public-chat` (endpoint public avec contrôle de l'entreprise, jetons visiteurs et rate limit) et `accept-chat-invitation` (JWT requis).
- Le premier superadministrateur doit être provisionné de façon contrôlée après confirmation de l'adresse e-mail à autoriser.

## Déploiement Cloudflare Pages
Le projet Pages `eloogo-chat` doit utiliser ce dépôt, la branche de production approuvée, la commande de build `true` et le répertoire de sortie `apps/eloogo-chat`. Les routes publiques utilisent `_redirects`. Ne configurez pas Vercel.

## Validation nécessaire avant production
- Vérifier les URL de redirection autorisées dans Supabase Auth pour `https://chat.eloogo.app/**`.
- Tester inscription, confirmation e-mail, connexion, création d'entreprise, invitations et chat dans un navigateur réel.
- Désigner le premier superadministrateur.
- Brancher un prestataire de paiement et valider les webhooks avant de vendre les plans payants.
- Vérifier la publication Cloudflare Pages et le domaine personnalisé après fusion.
