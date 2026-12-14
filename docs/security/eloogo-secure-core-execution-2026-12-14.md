# ElooGo Secure Core — exécution des phases 1 à 3

Date : 2026-12-14  
Branche de travail : `security/secure-core-phase-1-3`

## État de l'infrastructure vérifié

### Cloudflare Worker
- Worker de production : `eloogo`.
- Dernière version observée : `0a90f684-6cde-42be-9a95-5d4f8055b914`, déploiement du 2026-12-12.
- Routes de production : `eloogo.app/*` et `www.eloogo.app/*`.
- Binding de fichiers statiques `ASSETS` présent.
- Logs et traces activés; redaction des paramètres de requête activée.
- TLS strict, HTTPS forcé, TLS minimum 1.2 et HSTS avec includeSubDomains vérifiés.
- Cloudflare Managed Free Ruleset, règles de normalisation, réponse firewall et DDoS L7 présents.
- Une règle Cloudflare de limitation de débit existe pour le chat public.

### Supabase / PostgreSQL
- Projet ElooGo : `oibvuplacrxpycqcfwmy`, état `ACTIVE_HEALTHY`.
- 207 tables du schéma `public` observées avec RLS activé; aucune table publique sans RLS dans l'inventaire interrogé.
- 5 tables dans `sentinel_private`, toutes avec RLS activé.
- Aucun privilège USAGE direct sur `sentinel_private` pour `anon` ou `authenticated`.
- RPC `sentinel_admin_overview()` non exécutable par `anon`.
- Le centre Sentinel est protégé par MFA et par contrôle Super Admin côté base.

## Modifications appliquées

1. Migration de production `20261214090000_security_sentinel_remove_duplicate_tenant_identity_trigger` appliquée avec succès.
2. Le déclencheur historique redondant `prevent_tenant_member_identity_change` a été retiré. Le déclencheur canonique `tenant_member_identity_immutable` reste actif.
3. Contrôle SQL post-migration : exactement un déclencheur d'identité reste actif; isolation du schéma Sentinel et RLS confirmés.
4. Ajout de `scripts/security/check-secure-core-contract.mjs`, contrôle statique des garde-fous serveur, authentification, AAL2, Sentinel et protection d'identité.
5. Ajout de la commande locale `npm run security:check`.

## Alertes de sécurité encore ouvertes

Le Security Advisor Supabase signale :
- 12 fonctions `SECURITY DEFINER` exécutables par `anon`;
- 113 fonctions `SECURITY DEFINER` exécutables par `authenticated`;
- la protection Auth contre les mots de passe compromis désactivée.

Ces alertes ne sont pas 125 vulnérabilités confirmées. Les fonctions publiques recensées incluent des parcours métier intentionnels (site public, suivi de commande par jeton, invitation, portails scolaires, commande, formulaires). Leurs droits et contrôles doivent être examinés individuellement. Aucune révocation globale n'a été faite, afin de ne pas casser les flux clients ou administratifs.

La protection contre les mots de passe compromis est un réglage Supabase Auth hors des migrations SQL et des fonctions actuellement exposées par le connecteur. Elle reste à activer dans le tableau de bord Supabase puis à recontrôler.

## Limites de livraison

- Aucun workflow GitHub Actions n'a été lancé.
- Aucun nouveau fournisseur, projet Supabase, branche Supabase payante ou service payant n'a été créé.
- Le code est conservé sur une branche dédiée; il n'a pas été fusionné dans `main`.
- Le nouveau contrôle statique n'a pas été exécuté dans un environnement de build local dans cette session.
- Le Worker de production n'a pas été remplacé : son déploiement existant est déjà actif et son binding `ASSETS` est présent. Un nouveau bundle Worker compilé n'a pas été produit ni validé ici.
- Les phases 1 à 3 ne sont donc pas déclarées entièrement terminées : les contrôles de fondation existants ont été vérifiés et renforcés, mais la revue individuelle des fonctions privilégiées, l'activation du contrôle des mots de passe compromis, les tests d'isolation multi-tenant automatisés en environnement isolé, ainsi que la compilation et le déploiement applicatif restent des étapes obligatoires.

## Règle de mise en production

Ne pas déployer un nouveau bundle applicatif ou révoquer des ACL en masse avant :
1. build de production réussi;
2. tests unitaires et contrôle `npm run security:check` réussis;
3. tests d'isolation avec deux tenants synthétiques dans un environnement isolé;
4. revue des fonctions privilégiées et des droits effectifs;
5. validation des flux de connexion, marketplace, paiements, emails, médias et espaces administrateurs;
6. plan de retour arrière et smoke tests sur les deux domaines de production.


## Ajout du noyau Rust — 2026-12-14

Une première implémentation Rust est maintenant présente dans
`crates/eloogo-secure-core` :

- évaluateur d'autorisation fail-closed (frontière multi-tenant, appartenance active,
  permission exacte et exigence AAL2);
- validation de l'idempotence (nouvelle requête, rejeu identique, conflit de payload);
- validation du format des événements d'audit;
- huit tests unitaires Rust couvrant les refus et cas nominaux;
- commandes `npm run secure-core:test` et `npm run secure-core:build:wasm`.

**Limite de livraison :** le code Rust est créé mais pas encore compilé ni exécuté dans cet
environnement (aucun compilateur Rust/Cargo disponible). Le module WASM n'a donc pas encore
été produit, raccordé au Worker ou déployé. Le Worker de production reste inchangé. Il serait
dangereux de déclarer le noyau actif ou de publier un bundle non compilé. La prochaine étape
technique est de compiler et exécuter les tests Rust, générer le module WASM, l'intégrer au
chemin serveur avec des données d'autorisation vérifiées côté serveur, puis effectuer un build
complet et des smoke tests avant déploiement.
