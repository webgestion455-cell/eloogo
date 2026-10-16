# ElooGo Security Sentinel — état initial de sécurité

- Date de collecte : 2026-10-17 UTC
- Dépôt inspecté : `webgestion455-cell/eloogo`
- Référence Git inspectée : `main` — `0567977d441653296dec946012a340e3a009c65f`
- Projet Supabase inspecté : `oibvuplacrxpycqcfwmy` (ElooGo, `eu-central-1`, PostgreSQL 17.11, état `ACTIVE_HEALTHY`)
- Zone Cloudflare inspectée : `eloogo.app`
- Nature de l'audit : inspection en lecture seule. Aucun code métier, schéma, paramètre de production ou donnée client n'a été modifié par cet audit.
- Portée : dépôt, workflows, schéma SQL/RLS, fonctions privilégiées, Edge Function, configuration Cloudflare et avis Supabase accessibles via les connexions existantes.

## 1. Architecture réellement observée

- Application web : React + TypeScript, TanStack Start, Vite/Nitro.
- Backend et données : Supabase PostgreSQL, API Data, fonctions SQL/RPC, RLS et migrations.
- Fonctions Edge Supabase : une fonction active identifiée, `eloogo-notification-dispatch`, version 5.
- Hébergement : Cloudflare Pages, projet `eloogo`, production branch `main`, domaines `eloogo.app` et `www.eloogo.app`.
- CI : GitHub Actions avec tests Vitest et build de production; workflow mobile distinct.
- Données observées : 63 tables du schéma `public`, toutes signalées avec RLS activé; 62 migrations rapportées par Supabase au moment de la collecte.

## 2. Constat de priorité élevée à valider/corriger

### SEC-001 — Politique UPDATE de `public.tenant_members` ne contraignant pas les nouvelles valeurs
**Sévérité provisoire : élevée. Confiance : élevée sur la configuration observée; exploitabilité non testée.**

La politique live `team manage update` a :
- `USING (has_tenant_permission(tenant_id, 'team.manage') AND role <> 'owner')`
- `WITH CHECK (role <> 'owner')`

Le rôle `authenticated` possède des privilèges UPDATE sur les colonnes `tenant_id` et `user_id`. Le prédicat `WITH CHECK` observé ne réimpose ni la permission sur le tenant cible ni l'association de l'utilisateur au tenant d'origine. Cela crée un risque de réaffectation de ligne d'appartenance à un autre tenant ou à un autre utilisateur par un membre autorisé à gérer l'équipe. Aucun test d'exploitation n'a été exécuté sur la production.

**Mesure recommandée :** dans une migration dédiée, rendre l'identité de la ligne immuable pour les opérations client (révoquer les UPDATE sur `tenant_id`/`user_id` et autres colonnes d'identité, et/ou imposer un `WITH CHECK` strict qui préserve tenant/utilisateur et autorisation). Ajouter un test de régression avec deux tenants synthétiques en environnement isolé. Revue et test requis avant application à la production.

## 3. Avis Supabase observés

L'Advisor sécurité renvoie au moment de la collecte :
- 9 fonctions `SECURITY DEFINER` exécutables par `anon`;
- 42 fonctions `SECURITY DEFINER` exécutables par `authenticated`;
- 1 avertissement : protection contre les mots de passe compromis désactivée.

Ces nombres sont des alertes de revue, **pas 51 vulnérabilités confirmées** : plusieurs fonctions sont des points d'entrée publics intentionnels et plusieurs fonctions privilégiées vérifient explicitement le rôle ou l'appartenance. Chaque fonction doit être classée par intention, ACL et vérification d'autorisation. Exemples publics identifiés : réservation, aperçu d'invitation par jeton, site public, suivi de commande par jeton et portail scolaire par code.

Les avis performance comprennent des appels RLS réévalués par ligne et des politiques permissives multiples. Ils sont à traiter après la revue de sécurité, sans modifier aveuglément les politiques métier.

## 4. Contrôles existants constatés

- RLS activé sur les 63 tables du schéma `public` listées par l'outil.
- Politiques explicites de refus client sur `payment_events`, `student_portal_attempts` et `tenant_payment_secrets`.
- Migration visant à limiter `has_role` à l'utilisateur courant.
- Plusieurs fonctions privilégiées contrôlent explicitement `has_role`, `has_tenant_permission` ou `auth.uid()`.
- En-têtes ajoutés par `src/server.ts` : `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP limitée à `frame-ancestors 'self'` et HSTS sur les requêtes HTTPS.
- Cloudflare : certificat SSL actif, mode SSL `full`, TLS minimum 1.2, redirection HTTPS activée, Cloudflare Managed Free WAF Ruleset activé.
- Le code de l'Edge Function utilise un en-tête `x-eloogo-dispatch-token` et une RPC de validation interne; `verify_jwt=false` n'est donc pas à lui seul une preuve de faille. La revue complète du flux et des limites d'abus reste requise.

## 5. Lacunes ou risques à traiter

### SEC-002 — Tests de sécurité non intégrés à la CI principale
Le workflow `.github/workflows/ci.yml` déclenche tests unitaires et build sur PR vers `main`, mais n'exécute pas explicitement de vérification RLS/multitenant, audit de dépendances, scan de secrets ou analyse statique de sécurité.

### SEC-003 — Analyse passive ZAP insuffisamment déclenchée
`.github/workflows/security-baseline.yml` lance OWASP ZAP passif sur `https://eloogo.app`, mais les déclencheurs visibles sont manuels et un push sur `security/xss-url-hardening-2026-10`. Ce workflow ne constitue pas une surveillance automatique à chaque PR vers `main`. Il est configuré avec `fail_action: false`, donc le scan ne bloque pas la CI.

### SEC-004 — Absence de règle Cloudflare de rate limiting configurée dans la phase inspectée
La lecture du ruleset `http_ratelimit` n'a pas trouvé d'entrypoint ruleset. Cela ne prouve pas l'absence de toute limitation au niveau applicatif; des protections spécifiques existent dans certaines fonctions SQL. La couverture générale des endpoints publics doit être définie et testée avant d'ajouter des règles qui pourraient perturber les clients.

### SEC-005 — Politique CSP à renforcer avec prudence
L'en-tête CSP observé ne fixe que `frame-ancestors 'self'`. Il ne limite pas explicitement les sources de scripts, styles, images, connexions ou objets. Avant un durcissement, inventorier les ressources légitimes (Supabase, paiement, cartes, médias et scripts tiers) et déployer d'abord une politique de rapport/test si l'infrastructure le permet.

## 6. Configuration Cloudflare observée

- Zone `eloogo.app` active.
- Cloudflare Pages projet `eloogo`, relié au dépôt GitHub, production branch `main`.
- Déploiement production observé : commit `0567977d441653296dec946012a340e3a009c65f`.
- Un déploiement de prévisualisation du commit `8a8b271260c3fd68eafea753143fe961e7f472da` a réussi; cela ne signifie pas que ce commit est en production.
- Certificat SSL actif; `ssl=full`; TLS minimum `1.2`; `always_use_https=on`.
- Règles gérées WAF gratuites activées.
- Aucun entrypoint ruleset Cloudflare `http_ratelimit` trouvé dans l'API inspectée.
- Les noms de variables secrètes sont configurés dans le projet Pages de production, mais leurs valeurs ne sont pas lisibles via l'API et n'ont pas été vérifiées. Aucune valeur secrète n'a été copiée dans ce rapport.

## 7. Limites et éléments non vérifiés

- Aucun pentest actif ni test destructif n'a été exécuté sur la production.
- Aucun test authentifié avec deux comptes clients de test n'a été effectué; l'isolation multitenant doit être démontrée sur un environnement isolé.
- L'absence de résultats d'une recherche GitHub ne prouve pas l'absence de vulnérabilités.
- Les valeurs des secrets, la protection de branche GitHub, la configuration Auth complète, la rétention des journaux, la sauvegarde/restauration réelle et le coût/plan exact de toutes les options Cloudflare n'ont pas été entièrement vérifiés.
- Les résultats d'analyse de dépendances n'ont pas encore été exécutés dans cette phase.
- Le dashboard Security Sentinel n'existe pas encore à la date de référence.

## 8. Plan prioritaire proposé

1. Corriger et tester SEC-001 dans un environnement isolé, puis préparer une migration et une PR; ne pas appliquer à la production sans validation et plan de retour arrière.
2. Ajouter des tests RLS/multitenant reproductibles utilisant deux tenants synthétiques, en commençant par `tenant_members`, puis `records`, `orders`, conversations, documents et données financières.
3. Créer le schéma interne du Sentinel dans un espace non exposé à l'API publique si possible; accès uniquement via fonctions serveur vérifiant un rôle plateforme dédié, sans accès client direct.
4. Ajouter des contrôles déterministes dans GitHub Actions : migrations/RLS, secrets, dépendances, lint/typecheck/tests et build; scans non destructifs seulement.
5. Ajouter une analyse périodique via les mécanismes déjà disponibles, avec état de dernière exécution et alerte sur échec/retard.
6. Après validation de l'architecture, construire le tableau de bord interne et l'historique des constats; les corrections automatiques restent en mode proposition/PR, sans déploiement autonome.
7. Préparer le durcissement Cloudflare (rate limiting/CSP) avec mesures d'impact, règles ciblées et tests, sans changement direct de production pendant l'audit.

## 9. État de phase

**Phase 1 — Audit initial : collecte en lecture seule effectuée; risque élevé de politique RLS identifié; aucune modification de production effectuée.**

**Phase 2 — Architecture :** à formaliser en gardant GitHub Actions, Supabase et Cloudflare existants. Aucun nouveau fournisseur ou service payant n'est requis pour le socle initial.
