# ElooGo — audit transversal des secteurs
Date : 2026-10-17

## Périmètre vérifié
- Dépôt GitHub principal, configuration des secteurs, registre de navigation, rôles déclarés, modèles de sites et tests existants.
- Schéma et migrations Supabase consultés en lecture seule.
- CI de la branche principale observée avant ce changement : succès sur le commit `ad54833a9803b97aa1e4987383cd316901d5d888`.
- Secteurs déclarés disponibles : Restaurant, École, Clinique, Hôtel, BTP, Commerce, Mode & couture (7).

## Correctifs apportés dans cette passe
1. **Tableaux de bord non-restaurant :** les erreurs de lecture de l'abonnement et du site public étaient ignorées. Elles sont désormais remontées par la requête, comme les erreurs de données métier, plutôt que d'afficher un état potentiellement trompeur.
2. **États de chargement et d'erreur :** le tableau de bord affiche un état de chargement responsive et une erreur compréhensible avec action « Réessayer » au lieu de présenter prématurément des compteurs vides.
3. **Régression multi-secteurs :** ajout d'une matrice de tests vérifiant la parité entre secteurs affichés publiquement et secteurs activables, la présence de rôles propriétaire et de modèles dédiés, ainsi que les quatre destinations mobiles prioritaires de chacun des sept secteurs.
4. **Navigation mobile :** la matrice utilise les modules réellement provisionnés par secteur, y compris les modules commerce activés pour Mode & couture.
5. **Mode & couture :** le formulaire public de demande était enregistré comme simple prospect, sans type de tenue ni contexte de commande. Il crée maintenant une vraie fiche `custom_order`, avec type de tenue, tissu, inspiration et date de livraison facultative. Les mesures corporelles ne sont pas demandées dans le formulaire public ; l'atelier organise leur collecte de manière confidentielle.
6. **Réservations d'hôtel :** la validation du nombre de nuits utilisait une expression régulière trop échappée, qui pouvait rejeter les nombres saisis normalement. Elle est remplacée par une validation testée, limitée à 1–365 nuits.
7. **Catalogue public commerce/mode :** la fonction publique limitait auparavant tous les contenus publics confondus à 200 lignes, sans ordre défini dans la sous-requête limitée. Pour les catalogues fournis, cela pouvait exclure des produits de façon imprévisible. La migration sépare les produits (jusqu’à 1 000, tri déterministe) des autres contenus publics (jusqu’à 200), pour qu’ils ne se concurrencent plus dans la même limite.

## Contrôles et limites
- Les tests et le build de production doivent réussir sur le commit final avant fusion et déploiement.
- L'audit statique et la CI ne remplacent pas un test E2E authentifié des parcours complets de chaque métier. Aucun compte de test dédié par secteur ni jeu de données de recette isolé n'a été fourni dans cette passe ; aucune commande, réservation, fiche patient, dossier scolaire ou donnée client réelle n'a été créée ou supprimée pour tester la production.
- Les avis Supabase de sécurité/performance sont des pistes à traiter individuellement. Les fonctions privilégiées ne doivent pas être révoquées en bloc sans classifier leur usage public et leurs contrôles d'accès.
- Ce rapport distingue les contrôles automatisés et le code inspecté des parcours de production qui restent à vérifier avec des comptes de recette.

## Liens de contrôle
- CI : https://github.com/webgestion455-cell/eloogo/actions
- Dépôt : https://github.com/webgestion455-cell/eloogo
- Application : https://www.eloogo.app/
