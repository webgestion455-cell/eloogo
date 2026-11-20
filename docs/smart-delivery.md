# ElooGo Smart Delivery — stack sans abonnement

## Composants gratuits retenus

- **Routage estimatif intégré** : calcul géodésique local, sans appel API, clé, compte fournisseur ni abonnement. Le moteur estime la distance routière avec un coefficient de détour prudent et le temps avec des vitesses urbaines moyennes par véhicule.
- **Zones de livraison** : polygones circulaires calculés localement à partir du temps estimé. Les zones sont des estimations de portée, pas des isochrones routières exactes.
- **Géocodage** : Photon / OpenStreetMap, logiciel open source et endpoint public sans clé. L'endpoint public applique une politique d'usage équitable et n'offre aucune garantie de disponibilité ; prévoir des coordonnées saisies ou une solution auto-hébergée si le volume devient élevé.
- **Carte** : Leaflet et fonds cartographiques OpenStreetMap/Esri selon la configuration actuelle. Respecter les conditions d'attribution et d'utilisation des tuiles ; un volume SaaS important peut nécessiter un serveur de tuiles auto-hébergé.
- **Données économiques** : aucune donnée de carburant ou inflation n'est inventée. Le tarif de base est paramétré par l'entreprise ; les observations économiques ne sont utilisées que si elles sont sourcées, datées et dans la bonne devise.

## Limites clairement affichées

Le moteur sans API payante ne prétend pas calculer un itinéraire routier exact. Il ne connaît pas les sens uniques, les routes fermées, les ponts, le trafic en direct, la météo ni la disponibilité des livreurs. Les distances, temps et zones sont des estimations indicatives. Les frais affichés au client sont calculés côté serveur avec la même estimation et sont figés dans le snapshot de commande.

Pour une navigation routière exacte à grande échelle, une instance auto-hébergée de Valhalla ou OSRM peut être ajoutée plus tard sur une machine que l'entreprise contrôle. Ce n'est pas nécessaire pour activer le mode estimatif actuel et cela ne doit pas introduire d'abonnement obligatoire.

## Sécurité et commandes

- Les coordonnées et prix sont traités côté serveur.
- Les devis sont liés au panier, expirent et ne peuvent être consommés qu'une fois.
- Les frais acceptés sont figés sur la commande.
- Les profils et zones restent isolés par entreprise avec les règles RLS existantes.
- Les politiques pays, plafonds et activation restent administrés par superadmin avec MFA.
- Le cron Cloudflare existant traite la file de tâches et les rafraîchissements planifiés.

## Paramétrage tarifaire

Le calcul du prix utilise les champs configurables par entreprise : frais de base, coût kilométrique, coût par minute, marge, minimum, maximum et seuil de livraison gratuite. Aucune valeur de carburant, d'inflation ou de coût local n'est préremplie à partir d'une supposition. Le superadmin peut enregistrer une observation économique uniquement avec une source vérifiable.

## Migrations et validation

Les migrations restent additives et doivent être appliquées dans l'ordre après revue et tests. Les transactions de validation précédentes ont été annulées ; elles n'ont pas modifié la base de production. Le build et la suite de tests doivent réussir avant fusion et déploiement.
