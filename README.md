# Presence Hub

PROJET : PLATEFORME SAAS MULTI-TENANT POUR CRÉER ET GÉRER LA PRÉSENCE NUMÉRIQUE D'ENTREPRISES
1. VISION DU PRODUIT
Construis une plateforme SaaS multi-tenant professionnelle permettant à une entreprise de créer son espace numérique complet en quelques minutes.

La plateforme doit permettre à une entreprise de :

créer un compte ;

choisir son domaine d'activité ;

choisir un abonnement ;

renseigner les informations de son entreprise ;

obtenir automatiquement un site web public professionnel adapté à son secteur ;

obtenir automatiquement un dashboard d'administration adapté à son secteur ;

gérer son contenu, ses utilisateurs, ses clients et ses fonctionnalités depuis ce dashboard ;

obtenir une URL publique sous forme de sous-domaine ou slug selon son abonnement ;

pouvoir connecter un domaine personnalisé selon son abonnement ;

gérer toute son activité depuis la plateforme.

IMPORTANT :

Ce n'est PAS simplement un générateur de sites web.

Le produit doit être conçu comme une véritable infrastructure SaaS permettant de créer des environnements numériques spécialisés pour différents types d'entreprises.

Architecture générale :

PLATEFORME SAAS
→ Tenant entreprise
→ Site public
→ Dashboard privé
→ Modules métier
→ Utilisateurs et permissions
→ Abonnement
→ Domaine
→ Analytics
→ Paramètres

Chaque entreprise doit être complètement isolée des autres.

style visuel

modèle

image principale

langue

devise

Étape 6 :
Création automatique.

Afficher une animation de création :

"Création de votre espace..."
"Configuration de votre site..."
"Configuration du dashboard..."
"Configuration de votre adresse..."
"Finalisation..."

Puis afficher :

"Votre espace est prêt."

texte coupé ;

menus impossibles à fermer ;

modales dépassant l'écran.

==================================================
6. DASHBOARD GÉNÉRAL
Afficher :

chiffre d'affaires lorsque pertinent ;

visiteurs ;

prospects ;

clients ;

commandes ;

réservations ;

activité récente ;

notifications ;

statistiques ;

tâches ;

état de l'abonnement ;

état du site ;

domaine.

Le dashboard doit être dynamique selon le secteur.

==================================================
7. GESTION DU SITE PUBLIC
Chaque tenant obtient automatiquement un site public.

Le site doit être généré à partir d'un système de templates.

Ne pas créer un site différent codé manuellement pour chaque entreprise.

Créer :

Theme
→ Template
→ Sections
→ Contenu du tenant

Le propriétaire doit pouvoir modifier :

logo ;

couleurs ;

typographies ;

textes ;

images ;

sections ;

ordre des sections ;

boutons ;

coordonnées ;

réseaux sociaux ;

SEO.

Prévoir un éditeur visuel simple.

Pas nécessairement un clone complet de Webflow.

Le système doit rester performant.
Prévoir une architecture permettant plusieurs fournisseurs de paiement.

Ne pas coder les informations bancaires directement.

Utiliser des fournisseurs de paiement conformes.

Prévoir :

abonnement ;

renouvellement ;

paiement échoué ;

période de grâce ;

annulation ;

changement de plan ;

upgrade ;

downgrade ;

factures ;

historique des paiements ;

webhooks sécurisés ;

idempotence.

==================================================
13. UTILISATEURS ET PERMISSIONS
Une entreprise peut avoir plusieurs utilisateurs.

Rôles généraux :

Owner
Admin
Manager
Staff
Viewer

Mais les rôles doivent pouvoir être adaptés par secteur.

Exemple restaurant :

Owner
Manager
Cashier
Waiter
Kitchen

École :

Owner
Director
Teacher
Accountant
Secretary

Clinique :

Admin
Doctor
Nurse
Reception
Accountant

Créer un véritable système RBAC.

Chaque action sensible doit vérifier les permissions côté serveur.

prospects ;

clients ;

rendez-vous ;

devis ;

factures ;

projets ;

tâches ;

paiements ;

documents.

==================================================
21. CMS
Créer un CMS permettant de gérer :

pages ;

articles ;

images ;

vidéos ;

FAQ ;

témoignages ;

menus ;

SEO.

Prévoir brouillon / publié.

==================================================
22. SEO
Chaque site public doit avoir :

title ;

meta description ;

Open Graph ;

sitemap ;

robots.txt ;

URLs propres ;

canonical ;

données structurées lorsque pertinent ;

favicon ;

partage social.

Créer un formulaire SEO dans le dashboard.

Prévoir :

email/password ;

vérification email ;

reset password sécurisé ;

sessions sécurisées ;

logout global ;

gestion des appareils ;

2FA lorsque disponible ;

protection contre brute force ;

détection de connexion suspecte.

Ne jamais révéler si un email existe dans les messages d'erreur sensibles.

==================================================
29. AUDIT LOG
Créer un journal d'audit.

Enregistrer les actions sensibles :

connexion ;

modification utilisateur ;

changement de permission ;

suppression ;

export ;

changement abonnement ;

changement domaine ;

paiement ;

accès administratif.

Le tenant ne doit voir que ses propres logs.

Les administrateurs plateforme doivent avoir des logs séparés.

français ;

anglais.

Architecture i18n dès le départ.

Prévoir :

devise configurable ;

format date configurable ;

timezone configurable.

Le français doit être la langue initiale.

==================================================
37. EMAIL
Prévoir templates :

bienvenue ;

vérification ;

reset password ;

abonnement ;

paiement ;

facture ;

domaine ;

notification ;

invitation utilisateur.

Actions :

[Voir le site]
[Modifier]
[Personnaliser]
[Domaines]
[SEO]
[Publier]

Afficher aperçu du site.

==================================================
47. ÉDITEUR
Créer un éditeur permettant :

modifier texte ;

images ;

couleurs ;

sections ;

boutons ;

navigation ;

footer ;

SEO.

Prévoir sauvegarde automatique avec debounce.

Prévoir publication explicite.

==================================================
48. VERSIONING
Prévoir un système de version ou au minimum :

brouillon ;

publié ;

dernière publication.

Éviter qu'une modification accidentelle casse instantanément le site public.

==================================================
49. ARCHITECTURE EXTENSIBLE
Le produit doit être construit autour de modules.

Exemple :

Core
Auth
Billing
Domains
Sites
CMS
Analytics
Notifications

Puis :

RestaurantModule
SchoolModule
ClinicModule
HotelModule
ConstructionModule
CommerceModule

Chaque module doit pouvoir être activé/désactivé.

installabilité lorsque possible ;

icône ;

splash ;

responsive ;

interactions tactiles.

==================================================
58. ADMINISTRATION DES TEMPLATES
Le Super Admin doit pouvoir gérer :

templates ;

secteurs ;

sections ;

thèmes ;

composants ;

pages par défaut.

Créer un système permettant de publier un nouveau template sans modifier le code métier principal lorsque possible.

==================================================
59. FEATURE FLAGS
Créer un système de feature flags.

Permettre :

activer fonctionnalité ;

désactiver fonctionnalité ;

activer pour un plan ;

activer pour un secteur ;

activer pour un tenant spécifique.

rapide et fragile.

Si une fonctionnalité nécessite une intégration externe qui ne peut pas être configurée immédiatement, créer une abstraction propre et une interface de configuration plutôt que de simuler silencieusement un fonctionnement réel.

Ne prétends jamais qu'une fonctionnalité fonctionne si elle n'est pas réellement connectée.

Avant de considérer le projet terminé, vérifier :

isolation multi-tenant ;

permissions ;

auth ;

responsive ;

erreurs ;

sécurité ;

performance ;

navigation ;

création de tenant ;

création de site ;

dashboard ;

abonnements ;

domaines ;

CMS ;

modules métier ;

administration ;

analytics.

Le résultat final doit être professionnel, cohérent, sécurisé, responsive, extensible et réellement exploitable comme base d'un produit SaaS commercial.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ec7e649e-7f54-473f-890e-b4407a4246d7).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

#Eloogow

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
