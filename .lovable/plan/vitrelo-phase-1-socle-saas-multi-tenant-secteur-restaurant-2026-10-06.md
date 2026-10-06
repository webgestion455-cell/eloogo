# Vitrelo — Phase 1 : socle SaaS multi-tenant (secteur Restaurant)

Nom proposé : **Vitrelo** (vitrine + élan). `vitrelo.app` et `vitrelo.io` sont libres.

## Ce que l'utilisateur obtiendra
1. **Page d'accueil Vitrelo** (FR) : présentation, plans, bouton « Créer mon espace ».
2. **Comptes** : inscription email/mot de passe + Google, vérification email, mot de passe oublié, déconnexion. Messages d'erreur neutres (ne révèlent pas si un email existe).
3. **Assistant de création** (6 étapes) : secteur (Restaurant actif, autres « bientôt »), plan, infos entreprise, style/modèle/langue/devise, puis animation de création → « Votre espace est prêt ».
4. **Dashboard restaurant** : chiffres clés (réservations, commandes, clients, visiteurs), activité récente, état abonnement/site/adresse.
5. **Modules restaurant (niveau pro)** :
   - Menu : catégories, plats, options/suppléments, allergènes, disponibilité, photos.
   - Commande en ligne depuis le site : sur place, à emporter, livraison ; panier, créneaux.
   - **Livraison** : zones et frais par zone, minimum de commande, gestion des livreurs, attribution des commandes.
   - **Suivi en temps réel** : espace livreur sur mobile qui partage sa position ; le client et le restaurant voient le livreur bouger sur une carte Google Maps avec son trajet et l'heure d'arrivée estimée ; statuts (reçue, en préparation, en route, livrée).
   - Écran cuisine (commandes en direct), QR code menu par table, prise de commande serveur.
   - Réservations avec plan de salle et capacité, clients et historique.
   - Fidélité (points), codes promo, avis clients.
   - Les autres secteurs recevront ensuite le même niveau de fonctions pro, chacune adaptée à son métier.
6. **Site public généré** à `/s/<slug>` à partir de templates + sections, avec SEO (title, description, Open Graph, canonical, données structurées Restaurant).
7. **Éditeur du site** : textes, couleurs, sections (ordre, affichage), coordonnées, réseaux, SEO ; sauvegarde auto en brouillon, bouton « Publier » explicite, version publiée séparée.
8. **Équipe & rôles** : invitations, rôles restaurant (Owner, Manager, Cashier, Waiter, Kitchen), permissions vérifiées côté serveur.
9. **Journal d'audit** par entreprise.
10. **Abonnement** : plans affichés et choisis, statut visible ; encaissement réel en phase suivante (clairement indiqué « paiement non activé »).

## Reporté aux phases suivantes
Paiements réels, domaines personnalisés, CMS complet (articles, FAQ…), emails transactionnels personnalisés, autres secteurs, Super Admin & templates, feature flags, anglais, analytics avancées, PWA.

## Détails techniques
- Lovable Cloud : tables `tenants`, `tenant_members` (rôle par tenant), `role_permissions`, `sites` (draft_content / published_content JSON + published_at), `menu_categories`, `menu_items`, `reservations`, `orders`, `customers`, `audit_logs`, `plans`, `subscriptions`.
- Isolation : RLS sur chaque table via `is_tenant_member(tenant_id)` / `has_tenant_permission(tenant_id, perm)` (security definer). Rôles plateforme dans `user_roles` séparé.
- Site public lu via server function publique ne renvoyant que `published_content`.
- Registre de modules (`core`, `restaurant`…) et registre de sections/templates en code, extensible.
- i18n : dictionnaire FR dès le départ, structure prête pour EN ; devise/fuseau/format date par tenant.
- Design : sobre et premium, vert profond + ivoire, typographies Fraunces / Manrope.
