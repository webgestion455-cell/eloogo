# Marketplace phase 4 — livraison prouvée, litiges, libération des fonds

**Modèle financier.** Les fonds du vendeur ne deviennent retirables (`mp_request_seller_payout` ne compte que les
commandes vendeur `delivered`) qu'après une preuve de livraison fiable et sans litige ouvert. Il s'agit d'une
**retenue interne dans le grand livre ElooGo, pas d'un séquestre réglementé**. Aucun texte public ne doit parler de « séquestre »
tant qu'un prestataire habilité n'a pas confirmé par écrit un mécanisme de conservation des fonds.

| Événement | Effet |
|---|---|
| L'acheteur confirme la réception (bouton) ou le vendeur saisit le code à 6 chiffres de l'acheteur | Livraison validée, fonds libérés |
| Le vendeur déclare « livré » sans code | Fenêtre de contestation de 72 h annoncée à l'acheteur ; libération automatique à l'échéance (cron 15 min) s'il n'y a aucun litige |
| Un litige est ouvert | La commande passe en `disputed`, aucune libération automatique ; décision motivée d'un administrateur |
| Décision « rembourser » | Remboursement par le flux retours/remboursements existant (vérifié FedaPay), fonds retenus tant qu'il n'est pas traité |
| Décision « libérer » | Commande `delivered`, fonds retirables |

## Mise en production (dans cet ordre)
1. Appliquer `supabase/migrations/20261220231956_marketplace_delivery_proof_disputes.sql`.
2. Définir le secret Worker `MARKETPLACE_DELIVERY_CODE_SECRET` (≥ 32 caractères aléatoires). Sans lui, le code est désactivé
   et l'acheteur confirme avec le bouton.
3. La libération automatique utilise le Cron Trigger déjà actif du Worker (toutes les 15 minutes) ; aucun secret cron supplémentaire n'est nécessaire.
4. L'administration exige une session MFA de niveau AAL2 (code TOTP).

## Configuration Auth

Le flux de connexion par mot de passe et TOTP ne nécessite pas de redirection externe. Pour les futurs liens de confirmation ou de récupération d'accès depuis le sous-domaine, ajouter `https://marketplace.eloogo.app/**` aux URL de redirection autorisées dans Supabase Auth.

## Pages
- Acheteur : `/orders/<numéro>` (code, confirmation, litige) ; vendeur : `/seller/delivery` ; administrateur : `/admin/disputes`.
