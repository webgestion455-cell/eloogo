# ElooGo — Référence produit et architecture actuelle

Document de référence actualisé le 26 novembre 2026. Les tarifs et droits ci-dessous ont été comparés aux tables `plans` et `plan_prices` du projet Supabase de production.

## Offres et prix

| Plan | Afrique (XOF) | Europe (EUR) | Amérique du Nord (USD) | Autres régions (USD) |
|---|---:|---:|---:|---:|
| Essentiel | 0 | 0 | 0 | 0 |
| Pro | 4 900 / mois | 12 / mois | 14 / mois | 9 / mois |
| Business | 14 900 / mois | 39 / mois | 45 / mois | 29 / mois |
| Entreprise | Sur devis | Sur devis | Sur devis | Sur devis |

- La facturation annuelle correspond à 10 mensualités (2 mois offerts).
- Les plans Pro et Business ouvrent droit à un essai gratuit de 14 jours à la création de l’espace. Aucun prélèvement automatique n’est déclenché à la fin de l’essai. Aucun prélèvement automatique n’est déclenché à la fin de l’essai ; l’espace revient au plan Essentiel si le client ne souscrit pas.
- Essentiel : gratuit, 2 utilisateurs, paiements en ligne non inclus, commission ElooGo de 0 %.
- Pro : 5 utilisateurs, domaine personnalisé, suivi de livraison, paiements en ligne, Finance, Marketing et Audit ; commission ElooGo de 1,5 %.
- Business : 25 utilisateurs, fonctionnalités Pro, multi-sites, retrait de la marque ElooGo, assistance prioritaire ; commission ElooGo de 0 %.
- Les tarifs des domaines sont affichés séparément avant achat. Aucune marge supplémentaire ne doit être ajoutée sans validation commerciale.

## Paiements

- Les intégrations présentes dans le code sont FedaPay et PayPal.
- La disponibilité dépend de la région, des clés serveur et de l’activation explicite dans les paramètres de la plateforme.
- La configuration de production consultée indique FedaPay activé, PayPal désactivé et la catégorie carte désactivée. La présence d’une intégration dans le code ne signifie pas qu’elle est disponible pour tous les clients.
- KkiaPay n’est pas confirmé comme intégration opérationnelle dans le code examiné.
- Les transactions et événements historiques sont conservés pour la comptabilité et l’audit. Les anciennes références de prestataires dans les migrations historiques ne sont pas des intégrations actives.

## Messagerie et infrastructure

- E-mails sortants : relais central priorisé Brevo, Gmail, puis Sendpository.
- E-mails entrants : Cloudflare Email Routing vers le Worker ElooGo.
- Hébergement applicatif : Cloudflare Worker `eloogo`.
- Authentification, base de données et stockage : Supabase.

## Principes techniques

- Les prix proviennent de `plan_prices` côté serveur et ne sont pas acceptés depuis le navigateur comme source de vérité.
- Les droits des plans sont définis par `plans.features` et reflétés dans `src/lib/plan-features.ts`.
- Les webhooks de paiement doivent vérifier leur signature, le montant, la devise et la référence avant toute activation.
- Les événements de paiement sont idempotents ; les historiques comptables ne sont pas supprimés lors du retrait d’un prestataire.
- Aucun prestataire de paiement ou d’e-mail ne doit être annoncé comme actif sans configuration et activation vérifiées.
