# ElooGo Security Sentinel — architecture proposée (phase 2)

Cette proposition s'appuie sur l'état initial documenté dans `eloogo-security-sentinel-baseline-2026-10-17.md`. Elle ne déploie rien et n'applique aucune migration.

## Objectifs de conception

1. Priorité à l'isolation multitenant et aux privilèges SQL.
2. Réutilisation exclusive des ressources déjà présentes : GitHub Actions, Supabase/PostgreSQL, Cloudflare Pages/Workers/WAF et mécanismes d'audit existants.
3. Résultats confidentiels : jamais visibles dans les dashboards des entreprises clientes.
4. Traçabilité : preuve, règle, version du scanner, commit, date, confiance, sévérité, état et historique.
5. Aucun correctif appliqué automatiquement en production; les changements sensibles nécessitent une approbation humaine.
6. Fonctionnement utile sans IA externe : règles déterministes, tests, analyse de diff, avis Supabase et scans passifs. L'assistance IA reste facultative et n'a aucun accès aux secrets.

## Architecture logique

### A. Collecte et exécution
- **À chaque pull request vers `main`** : tests existants, build, vérification des migrations/politiques, scan de secrets, revue des dépendances et tests de sécurité non destructifs.
- **À chaque changement de migrations SQL/RLS** : contrôle spécialisé qui échoue si une nouvelle politique d'UPDATE omet un `WITH CHECK` approprié, si une table exposée n'a pas RLS ou si un privilège public est ajouté sans justification.
- **Périodiquement** : analyse passive des pages publiques et contrôle de l'état des workflows/scans; le dashboard affiche la date de dernière exécution et les retards. Il s'agit de surveillance périodique, pas de temps réel.
- **Après déploiement** : vérifications HTTP et en-têtes non destructives, avec référence au commit déployé.
- Les scans de production restent passifs et limités. Les tests IDOR, mutations et tests à deux tenants tournent uniquement dans une branche/environnement isolé.

### B. Stockage Supabase privé
Créer un schéma PostgreSQL non exposé par l'API Data, par exemple `sentinel_private`, avec des tables :
- `operators` : utilisateur et capacités explicites (`viewer`, `analyst`, `remediator`, `approver`), aucun opérateur ajouté automatiquement.
- `scans` : identifiant, type, source, commit, début/fin, statut, version du moteur, résumé non sensible.
- `findings` : règle, sévérité, confiance, statut, référence de fichier/ligne ou ressource, preuve expurgée, empreinte de déduplication, premier/dernier constat.
- `finding_events` : changements d'état, décisions, commentaires, identités et horodatages.
- `remediation_proposals` : branche/PR, fichiers ciblés, tests exigés, résultats avant/après et état; aucune mise en production automatique.
- `runner_heartbeats` : dernière exécution réussie par scanner et prochaine échéance attendue.

Tous les accès client directs sont révoqués pour `anon` et `authenticated`. Les lectures/écritures passent par des fonctions serveur contrôlées. Les preuves doivent être minimisées et expurgées; aucun token, secret, contenu de document client ou donnée personnelle brute ne doit être stocké par défaut.

### C. Autorisation du centre
- Route sous `/_authenticated`, derrière MFA existant si celui-ci est compatible.
- Autorisation côté serveur sur chaque action; masquer un lien dans l'interface ne constitue pas une protection.
- Table `operators` séparée des rôles métiers et du rôle global `admin`; aucun accès Sentinel par défaut.
- Capacités séparées : consulter, lancer une analyse, proposer une correction, approuver une correction. L'approbation ne permet pas d'exécuter un déploiement automatiquement.
- Les RPC privilégiées sont dans un schéma non exposé si possible, avec `search_path` fixé, privilèges minimaux et contrôle explicite de l'identité.

### D. Interface
- Vue d'ensemble : posture, scans en retard, tendances et risques non résolus.
- Constat : preuve expurgée, ressource/commit, sévérité, confiance, statut, historique et test de régression.
- Filtres : gravité, statut, scanner, secteur/composant, période et commit.
- Cycle de vie : `new → triaged → accepted/fixed/false_positive → verified`; chaque transition est journalisée.
- Vue de correction : proposition/PR, tests obligatoires, approbateur, résultat de vérification et plan de retour arrière.
- Aucune interface de pentest libre et aucune exécution de commandes arbitraires depuis le tableau de bord.

## Politique de correction

- **Niveau A — automatique** : analyser, classifier, dédupliquer, enregistrer, produire un rapport et créer un test/proposition sans modifier la production.
- **Niveau B — isolé** : créer une branche, appliquer une modification candidate, exécuter les tests, ouvrir une PR. Échec d'un contrôle = arrêt et conservation des preuves.
- **Niveau C — approbation explicite** : RLS, privilèges SQL, authentification, rôles, facturation, secrets, infrastructure et déploiement. Exiger des tests verts, une sauvegarde ou restauration vérifiée, un rollback et un contrôle après déploiement.

## Scanners initiaux sans nouveau fournisseur

1. Contrôles SQL déterministes sur migrations, RLS, `SECURITY DEFINER`, `EXECUTE` et privilèges.
2. Tests Vitest/TypeScript et build existants.
3. Détection de secrets via les capacités GitHub déjà disponibles, à confirmer avant activation.
4. Revue de dépendances via les fonctions natives GitHub/Bun disponibles; disponibilité exacte à confirmer.
5. OWASP ZAP passif déjà référencé dans le dépôt.
6. Tests RLS multitenant avec deux tenants et utilisateurs synthétiques en environnement isolé.
7. Contrôles Cloudflare non destructifs : statut TLS, WAF, règles de limitation, déploiement et en-têtes.

Les alertes d'Advisor Supabase sont des signaux à examiner, pas des vulnérabilités automatiquement confirmées.

## Dépendances et décisions avant la phase 3

- Confirmer un environnement de test Supabase isolé ou un mécanisme de fixtures réinitialisables. Ne pas créer une branche Supabase payante sans validation de coût.
- Vérifier les capacités d'accès GitHub Actions et la présence (sans lire la valeur) d'un secret de collecte Supabase dédié. Si absent, les scans restent en artefacts GitHub jusqu'à configuration autorisée.
- Choisir explicitement les premiers opérateurs Sentinel par un mécanisme d'administration contrôlé.
- Corriger SEC-001 par une migration candidate et un test de régression dans une PR; ne pas appliquer à la production avant approbation.
- Établir une politique de rétention des preuves et de confidentialité.
- Le plan Supabase/Cloudflare exact et les limites de consommation doivent être vérifiés avant tout scan périodique intensif. Le socle peut rester sans nouveau service payant.

## Ordre d'implémentation recommandé

1. Test de régression isolé et proposition de correction SEC-001.
2. Garde-fous de CI et tests multitenant.
3. Tables privées, RPC contrôlées et journal d'audit Sentinel.
4. Interface de consultation et historique.
5. Scans planifiés et heartbeat.
6. Création de branches/PR de correction en mode proposition.
7. Mise en production progressive après approbation.

**État : architecture proposée uniquement. Aucune table Sentinel n'a été créée, aucune migration appliquée, aucun secret modifié et aucun déploiement effectué.**
