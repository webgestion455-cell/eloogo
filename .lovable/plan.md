# ElooGo — Phase 4 : production complète

C'est une très grosse demande. Je la découpe en 4 livraisons. Chaque livraison est testée avant de passer à la suivante, pour ne pas gaspiller vos crédits.

## Les prix que je vous propose (modifiables par le Super Admin)

Les prix sont adaptés au pouvoir d'achat de chaque région. La devise est choisie automatiquement selon le pays du visiteur, et il peut la changer.

| Plan | Afrique (XOF/XAF) | Europe (EUR) | Amérique du Nord (USD) | Autres (USD) |
|---|---|---|---|---|
| Essentiel (site + dashboard de base, sous-domaine ElooGo) | 0 | 0 | 0 | 0 |
| Pro (domaine perso, paiements en ligne, 5 utilisateurs) | 4 900 / mois | 12 € | 14 $ | 9 $ |
| Business (multi-sites, fintech, 25 utilisateurs, assistance prioritaire) | 14 900 / mois | 39 € | 45 $ | 29 $ |

- Annuel = 10 mois payés (2 mois offerts).
- Essai gratuit de 14 jours du plan Pro, sans carte : c'est ce qui attire le plus de clients rapidement.
- Commission sur les ventes des sites clients : 0 % sur Business, 1,5 % sur Pro, 3 % sur Essentiel.
- Domaines : prix d'achat chez le fournisseur + 35 % de marge (par exemple un .com acheté environ 11 $ est revendu environ 15 $ par an).

## Livraison 1 — Nouvelle marque et adaptation à tous les écrans
- Nouveau nom ElooGo, logo symbole animé, favicon, icône de l'application.
- Barre de navigation en bas sur mobile pour le site ElooGo et pour tous les sites des entreprises.
- Revue de chaque page pour qu'elle s'affiche bien sur toutes les tailles d'écran, du petit téléphone au grand écran.
- Image de fond générée pour chaque page, dégradés de couleur animés, transitions de type « morph » entre les pages, plus d'animations sur les pages d'accueil.

## Livraison 2 — Sécurité du compte et outils du Super Admin
- Connexion en deux étapes avec une application d'authentification (code à 6 chiffres) et des codes de secours.
- Liste des appareils connectés, avec un bouton « déconnecter » par appareil et un bouton « déconnecter partout ».
- Éditeur de modèles de site pour le Super Admin : sections, couleurs, polices, aperçu en direct, publication.

## Livraison 3 — Paiements et module fintech
- Abonnements payables par carte (Stripe), PayPal et Mobile Money (FedaPay ou CinetPay pour l'Afrique de l'Ouest). Le moyen proposé dépend du pays du client.
- Paiement en ligne sur les sites des entreprises, sur le compte de chaque entreprise. Chaque entreprise active ou désactive ses moyens de paiement.
- Module fintech : portefeuille de l'entreprise, encaissements, remboursements, relevés, rapprochement et export comptable.
- Tant qu'aucune clé n'est enregistrée, chaque moyen de paiement affiche « pas encore activé ».

## Livraison 4 — Restaurant, domaines et emails
- Commande en plusieurs étapes animées : panier, livraison, paiement, confirmation.
- Bouton « Partager ma position » qui remplit automatiquement l'adresse.
- Suivi de livraison en direct : moto animée qui suit la route réelle, temps restant, distance, étapes de la commande.
- Domaines personnalisés : recherche et achat depuis ElooGo, configuration automatique, certificat de sécurité, suivi de l'état.
- Emails automatiques avec Resend (bienvenue, factures, paiement échoué, commandes, réservations), actifs dès que la clé est ajoutée.

## Ce qui dépend de vous
- Clés Resend, Stripe, PayPal et FedaPay ou CinetPay. Vous pourrez les ajouter plus tard.
- L'achat automatique de domaines demande un compte revendeur chez un fournisseur de domaines, par exemple Namecheap ou OpenSRS. Il demande aussi qu'ElooGo soit hébergé sur une adresse qui accepte les domaines de vos clients. Je prépare tout le parcours, et il s'activera avec ces accès.

## Détails techniques
- Connexion en deux étapes : facteurs TOTP de l'authentification intégrée, avec un niveau de sécurité « aal2 » exigé dans `_authenticated`.
- Appareils : nouvelle table `user_sessions` (appareil, adresse IP, dernière activité), remplie à la connexion ; déconnexion à distance via le serveur.
- Prix : nouvelle table `plan_prices` (plan, région, devise, mensuel, annuel). Le pays est lu dans l'en-tête Cloudflare `cf-ipcountry`.
- Paiements : interface `PaymentProvider` unique (Stripe, PayPal, FedaPay), avec des webhooks idempotents dans `payment_events`.
- Fintech : tables `ledger_entries` et `payouts`, protégées par entreprise.
- Domaines : table `domains` (statut, enregistrement DNS, date d'expiration) et prestataire de domaines interchangeable.
- Emails : fonction d'envoi Resend unique avec des modèles, jamais d'envoi simulé.
