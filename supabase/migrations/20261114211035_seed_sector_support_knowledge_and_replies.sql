-- Sector-specific support articles and reply templates for every available ElooGo vertical.
insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'BTP : chantiers, matériaux et dépenses','secteur-btp-chantiers-materiaux-depenses','Secteur · BTP','Procédures pour les chantiers, rapports, matériaux, équipements, mouvements et dépenses.','# Espace BTP

## Modules
L’espace BTP couvre les chantiers, rapports de chantier, matériaux, dépenses, mouvements de matériaux et équipements.

## Suivi d’un chantier
Vérifier le client, l’adresse, le budget, le pourcentage d’avancement et le statut. Les rapports doivent être rattachés au bon chantier et datés.

## Matériaux
Contrôler la fiche matériau, l’unité, la quantité et les mouvements d’entrée ou de sortie. Vérifier le chantier de destination et le motif du mouvement.

## Dépenses
Vérifier la catégorie, le montant, le bénéficiaire ou fournisseur, le mode de paiement, la date et le justificatif. Ne pas corriger un écart en supprimant une dépense ; préserver la traçabilité et escalader les écarts financiers.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='secteur-btp-chantiers-materiaux-depenses');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Clinique : patients et rendez-vous','secteur-clinique-patients-rendez-vous','Secteur · Clinique','Aide opérationnelle pour les dossiers patients, rendez-vous, consultations et ordonnances.','# Espace Clinique

## Modules
L’espace Clinique organise les dossiers patients, les rendez-vous, les consultations et les ordonnances.

## Rendez-vous
Vérifier l’identité du patient dans l’espace autorisé, le praticien attribué, la date, la durée et le statut du rendez-vous. Distinguer nouveau, confirmé, terminé, annulé et absent.

## Dossier patient
Les informations médicales sont strictement confidentielles. Ne pas copier de diagnostic, allergie, traitement ou document médical dans une réponse de support. Demander au client de masquer les données de santé sur les captures d’écran.

## Escalade
Un problème d’affichage ou d’accès peut être traité comme un incident technique. Toute question sur un diagnostic, un traitement ou une décision médicale doit être renvoyée au professionnel de santé responsable. Le support ElooGo ne fournit aucun avis médical.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='secteur-clinique-patients-rendez-vous');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Commerce : catalogue, ventes et stocks','secteur-commerce-catalogue-ventes-stocks','Secteur · Commerce','Guide pour les produits, références, prix, ventes, fournisseurs et mouvements de stock.','# Espace Commerce

## Modules
L’espace Commerce gère le catalogue produits, les ventes, les commandes clients, les mouvements de stock, les fournisseurs et les livraisons selon les modules activés.

## Fiche produit
Vérifier le nom, la référence SKU, la catégorie, le prix, la quantité disponible, le statut, les variantes et les informations de livraison ou de retour.

## Écart de stock
Examiner les entrées et sorties, leur quantité, leur date et leur motif. Ne pas modifier directement le stock sans comprendre le mouvement à l’origine de l’écart.

## Commande et vente
Vérifier les articles, le total, le moyen de paiement et le statut de la commande. Pour une livraison, vérifier l’affectation et le suivi. Un paiement doit être confirmé côté serveur avant validation.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='secteur-commerce-catalogue-ventes-stocks');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'École : inscriptions, élèves et scolarité','secteur-ecole-inscriptions-eleves-scolarite','Secteur · École','Procédures de support pour les admissions, classes, notes, présences, échéances et portail parents.','# Espace École

## Modules
L’espace scolaire comprend les demandes de pré-inscription, élèves et étudiants, classes et filières, notes et bulletins, frais et scolarité, échéances, présences et absences, emploi du temps et personnel.

## Élève et matricule
Rechercher l’élève par son nom et son matricule. Vérifier la classe ou promotion liée et le statut de l’inscription. Un matricule doit rester unique ; ne pas créer un doublon pour contourner une erreur d’affichage.

## Paiements et soldes
Comparer l’échéance de scolarité, les paiements enregistrés, le reçu et le solde calculé. Distinguer paiement partiel, payé et à payer. Confirmer un paiement uniquement après vérification de la transaction.

## Portail parents / élèves
Vérifier l’adresse e-mail du responsable et l’association au bon élève. Ne jamais demander ni partager un code d’accès en clair. Pour les notes et bulletins, vérifier la période et le statut de publication avant d’annoncer leur disponibilité.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='secteur-ecole-inscriptions-eleves-scolarite');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Hôtel : chambres et réservations','secteur-hotel-chambres-reservations','Secteur · Hôtel','Accompagnement pour les chambres, réservations, arrivées, départs et tâches de ménage.','# Espace Hôtel

## Modules
L’espace Hôtel gère les chambres, les réservations et les tâches de ménage, avec les informations de séjour et de paiement associées.

## Réservation
Vérifier le nom du client, les dates d’arrivée, le nombre de nuits, la chambre attribuée, le montant et le statut. Une réservation non confirmée ne doit pas être présentée comme garantie.

## Disponibilité d’une chambre
Contrôler le statut de la chambre : disponible, occupée, en ménage ou hors service. Vérifier les chevauchements de dates avant de conseiller une modification.

## Arrivée et départ
Distinguer réservation confirmée, client arrivé, client parti et annulation. Pour un problème de facture ou de paiement, vérifier les opérations confirmées avant toute correction manuelle.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='secteur-hotel-chambres-reservations');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Mode & couture : commandes sur mesure','secteur-mode-couture-commandes-mesure','Secteur · Mode & couture','Accompagnement pour les collections, mesures, commandes personnalisées, essayages et tissus.','# Espace Mode & couture

## Modules
L’espace Mode & couture gère les collections, les mesures clients, les commandes sur mesure, les essayages et rendez-vous, ainsi que les tissus et fournitures.

## Commande sur mesure
Vérifier la référence de commande, le client, le type de tenue, le tissu, le prix convenu, la date de livraison et le statut : nouvelle, à confirmer, en coupe, en couture, essayage, terminée ou livrée.

## Fiche de mesures
Les mesures sont des données personnelles. Vérifier l’accès et l’association au bon client. Ne jamais reproduire des mesures dans un ticket public ou une réponse destinée à un tiers.

## Stock atelier
Contrôler la référence, la couleur, l’unité et la quantité disponible. Pour un retard, distinguer le manque de tissu, l’étape de confection et la date d’essayage avant d’annoncer un délai.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='secteur-mode-couture-commandes-mesure');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Restaurant : commandes, cuisine et livraison','secteur-restaurant-commandes-cuisine-livraison','Secteur · Restaurant','Guide de support pour les menus, commandes, cuisine, caisse, réservations et livraisons.','# Espace Restaurant

## Fonctions principales
L’espace Restaurant couvre le menu et les articles, les commandes, l’écran cuisine, les réservations, les clients, les ingrédients et recettes, la caisse et les livraisons.

## Diagnostic d’une commande
1. Retrouver la commande avec sa référence et vérifier son statut.
2. Contrôler les articles, quantités et options enregistrés.
3. Vérifier si la commande est en préparation, prête, remise au livreur ou livrée.
4. Pour une livraison, contrôler l’affectation du livreur et les dernières informations de suivi.
5. Pour un paiement, vérifier le rapprochement côté serveur avant de confirmer au client.

## Caisse et stocks
Pour un écart de caisse, identifier le service ou la session concernée et comparer les opérations enregistrées. Pour un stock incohérent, contrôler les mouvements, recettes et réservations de stock avant toute correction.

Ne jamais supprimer une commande ou un mouvement financier pour masquer un écart. Escalader les écarts non expliqués.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='secteur-restaurant-commandes-cuisine-livraison');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Restaurant — suivi d’une commande','<p>Bonjour,</p><p>Nous avons bien reçu votre demande concernant votre commande. Nous vérifions son statut auprès de l’espace restaurant et les dernières informations de préparation ou de livraison.</p><p>Nous vous communiquerons une mise à jour dès que la vérification sera terminée.</p><p>Cordialement,<br>L’équipe ElooGo</p>',70,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Restaurant — suivi d’une commande');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'École — dossier ou scolarité','<p>Bonjour,</p><p>Nous avons bien pris en compte votre demande concernant votre espace scolaire. Nous vérifions l’association du dossier, la classe ou l’échéance concernée avant de vous répondre.</p><p>Pour protéger les informations des élèves, merci de ne transmettre que les éléments strictement nécessaires.</p><p>Cordialement,<br>L’équipe ElooGo</p>',80,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='École — dossier ou scolarité');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Clinique — rendez-vous et dossier','<p>Bonjour,</p><p>Votre demande concernant l’espace clinique a bien été reçue. Nous vérifions le fonctionnement de la plateforme et l’accès au module concerné.</p><p>Pour des raisons de confidentialité, merci de ne pas inclure de diagnostic, traitement ou autre donnée médicale dans votre réponse. Toute question médicale doit être adressée à votre professionnel de santé.</p><p>Cordialement,<br>L’équipe ElooGo</p>',90,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Clinique — rendez-vous et dossier');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Hôtel — réservation','<p>Bonjour,</p><p>Nous vérifions les informations de la réservation concernée, notamment les dates, le statut et la chambre associée. Nous reviendrons vers vous dès que le contrôle sera terminé.</p><p>Une réservation ne peut être confirmée qu’après vérification de son statut dans l’espace ElooGo.</p><p>Cordialement,<br>L’équipe ElooGo</p>',100,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Hôtel — réservation');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'BTP — chantier ou stock de matériaux','<p>Bonjour,</p><p>Nous analysons votre demande concernant le suivi du chantier et les mouvements de matériaux. Nous vérifions les références, les quantités et les opérations enregistrées afin de préserver l’historique.</p><p>Merci de nous transmettre la référence du chantier et la date approximative de l’opération, sans partager de données confidentielles.</p><p>Cordialement,<br>L’équipe ElooGo</p>',110,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='BTP — chantier ou stock de matériaux');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Commerce — produit, commande ou stock','<p>Bonjour,</p><p>Nous vérifions la fiche produit, la commande ou les mouvements de stock concernés. Nous vous confirmerons les informations après contrôle des opérations enregistrées.</p><p>Merci de nous communiquer la référence du produit ou de la commande si elle est disponible.</p><p>Cordialement,<br>L’équipe ElooGo</p>',120,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Commerce — produit, commande ou stock');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Mode & couture — commande sur mesure','<p>Bonjour,</p><p>Nous avons bien reçu votre demande concernant une commande sur mesure. Nous vérifions la référence, l’étape de confection et le rendez-vous d’essayage associé.</p><p>Pour préserver la confidentialité de vos clients, merci de ne pas transmettre de mesures personnelles dans un canal public.</p><p>Cordialement,<br>L’équipe ElooGo</p>',130,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Mode & couture — commande sur mesure');
