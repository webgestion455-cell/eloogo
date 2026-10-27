# Base de données ElooGo Chat

Projet Supabase indépendant : `aowzgerusqptpggfeyzz` (région `eu-central-1`).

**Ne pas appliquer ces changements au projet Supabase ElooGo principal.** Le code produit et les fonctions serveur ElooGo Chat sont confinés à ce sous-dossier.

## Migrations appliquées au projet ElooGo Chat

Les migrations ci-dessous ont été appliquées dans le nouveau projet Supabase, dans cet ordre :

1. `20261027091844_eloogo_chat_core_multitenant_schema`
2. `20261027091853_eloogo_chat_core_rls_hardening`
3. `20261027092011_eloogo_chat_tenant_bootstrap_and_indexes`
4. `20261027092131_eloogo_chat_public_chat_rate_limits`
5. `20261027092144_eloogo_chat_public_chat_security_functions`
6. `20261027092504_eloogo_chat_private_brand_storage`
7. `20261027092837_eloogo_chat_internal_conversation_isolation`
8. `20261027092851_eloogo_chat_team_directory_and_message_policy`
9. `20261027092943_eloogo_chat_owner_and_conversation_policy_hardening`
10. `20261027093117_eloogo_chat_remove_public_invite_rpc`
11. `20261027093217_eloogo_chat_rls_policy_optimization`
12. `20261027093913_eloogo_chat_avoid_rls_policy_recursion`

Les noms et versions ci-dessus ont été vérifiés dans l'historique de migrations du projet dédié. Les migrations SQL de la base principale d'ElooGo ne doivent pas être réutilisées ici.

## Fonctions Edge

- `../supabase/functions/public-chat/index.ts` : endpoint public du chat client. Il vérifie le slug et l'état de l'entreprise, valide le jeton visiteur, limite les envois par visiteur et adresse IP, et n'expose que les messages de la conversation correspondante. `verify_jwt=false` est intentionnel pour les visiteurs anonymes ; l'endpoint effectue ses propres contrôles.
- `../supabase/functions/accept-chat-invitation/index.ts` : accepte une invitation uniquement avec un JWT valide et l'adresse e-mail correspondante. `verify_jwt=true`.

Les clés service-role sont uniquement utilisées dans l'environnement des Edge Functions. Elles ne doivent jamais être copiées dans les fichiers du navigateur.

## État de validation

- RLS activé sur les 14 tables du schéma public.
- Audit sécurité Supabase : aucun avis de sécurité détecté au dernier contrôle.
- Bucket de logos privé, limite 2 Mio, types PNG/JPEG/WebP.
- Le projet n'a pas encore été soumis à un test navigateur de bout en bout ; la configuration des redirections Auth et le premier superadministrateur restent nécessaires avant la production.
