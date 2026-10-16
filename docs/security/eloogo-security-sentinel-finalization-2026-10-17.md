# ElooGo Security Sentinel — finalisation et triage initial

Date : 2026-10-17

## Changements livrés dans cette branche

- Centre interne accessible via `/sentinel`, avec lien depuis le menu Super Admin.
- Vérification de rôle côté base via `public.claim_platform_admin()` avant toute lecture du registre.
- Schéma `sentinel_private` non exposé à l'API client, RLS activé et privilèges directs révoqués.
- Registre des constats, historique des scans et journal d'accès au centre.
- Garde-fou SQL sur `public.tenant_members` qui interdit de modifier `tenant_id` ou `user_id` lors d'un UPDATE.
- CSP renforcée et cache désactivé pour les réponses HTML SSR et `robots.txt`.
- CI avec contrôles de régression Sentinel, tests et build.
- Workflow de sécurité qui attend le déploiement Cloudflare, contrôle les en-têtes et lance ensuite le scan ZAP passif.

## Triage des alertes ZAP observées le 2026-10-16

Le rapport initial contenait 60 contrôles PASS, zéro FAIL et 7 catégories WARN :

| Règle | Observation initiale | Traitement |
|---|---|---|
| 10015 — Cache-Control | Pages HTML et robots.txt | Corrigé dans cette branche : HTML SSR `private, no-store`; `robots.txt` explicitement `no-store`. À confirmer par le scan post-déploiement. |
| 10049 — Contenu cacheable | Pages HTML publiques, page d'invitation et robots.txt | Même correction; les bundles statiques publics restent cacheables par la couche CDN. À confirmer par le scan post-déploiement. |
| 10055 — CSP directives | Politique limitée à `frame-ancestors` | Corrigé dans cette branche par une CSP avec `default-src`, `object-src`, `base-uri`, `form-action` et directives par type de ressource. À valider sur le scan post-déploiement. |
| 10098 — CORS large | Bundles JavaScript/CSS de première partie et robots.txt | À vérifier après déploiement. Les ressources publiques statiques ne contiennent pas de données d'utilisateur; toute API authentifiée ne doit pas utiliser CORS wildcard avec credentials. |
| 90003 — SRI absent | Pages qui chargent les ressources/bundles | À qualifier : l'absence de SRI sur des bundles de première partie servis depuis le même origin n'est pas équivalente à l'absence de contrôle sur un script tiers. La feuille Google Fonts est dynamique et ne doit pas recevoir une empreinte arbitraire. |
| 90004 — COEP | En-tête COEP absent | Accepté temporairement avec justification : `require-corp` peut bloquer les médias, polices ou intégrations cross-origin. Ne pas l'activer avant les tests de compatibilité complets. |
| 10109 — Application moderne | Détection heuristique | Information, pas une vulnérabilité à corriger. |

## Points de sécurité Supabase restant à traiter

- Les 9 fonctions `SECURITY DEFINER` exécutables par `anon` sont des points d'entrée publics. Certaines sont fonctionnelles par conception (site public, réservation, suivi par jeton, aperçu d'invitation, portail scolaire, clé VAPID et formulaires). Elles doivent être revues fonction par fonction; l'alerte Advisor ne prouve pas à elle seule une faille.
- Les 42 fonctions `SECURITY DEFINER` exécutables par `authenticated` doivent être classées individuellement selon les contrôles d'autorisation, ACL et données renvoyées.
- La protection contre les mots de passe compromis est désactivée selon Supabase Advisor. L'outil connecté permet de lire les avis et d'exécuter des migrations SQL, mais pas de modifier le réglage Auth correspondant. Il doit être activé dans Supabase Dashboard → Authentication → Security and Protection, puis recontrôlé dans Advisor.
- Les avertissements COEP/SRI/CORS doivent être revalidés par le scan post-déploiement; ne pas les déclarer résolus avant lecture du nouveau rapport.

## Sécurité et déploiement

Le dashboard n'expose pas de secrets, données brutes de clients ni jetons. Aucun test destructif n'est exécuté en production. Les résultats ZAP sont passifs et ne remplacent pas un test d'isolation multi-tenant dans un environnement de test isolé.


## Configuration Cloudflare appliquée après le premier smoke test

Le contrôle post-déploiement a mis en évidence que la règle Cloudflare de transformation des en-têtes (`ElooGo Security Response Headers`, règle `eloogo_security_headers`) remplaçait la CSP applicative par la seule valeur `frame-ancestors 'self'`. La règle a été mise à jour en version 2 pour appliquer la CSP complète (directives `default-src`, `object-src`, `base-uri`, `script-src`, `style-src`, `font-src`, `img-src`, `connect-src`, `frame-src`, `form-action` et `upgrade-insecure-requests`). La validation finale attend le nouveau smoke test et le scan ZAP post-déploiement; l'échec du contrôle initial n'est pas masqué.
