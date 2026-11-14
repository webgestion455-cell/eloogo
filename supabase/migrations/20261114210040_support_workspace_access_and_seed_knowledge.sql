-- Support workspace access, searchable knowledge base and professional reply templates.
grant select on table public.platform_customer_email_conversations to authenticated;
drop policy if exists platform_customer_email_support_read on public.platform_customer_email_conversations;
create policy platform_customer_email_support_read
on public.platform_customer_email_conversations
for select to authenticated
using (public.claim_platform_support());

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Abonnements, facturation et période de grâce','abonnements-facturation-et-periode-de-grace','Facturation','Vérification des abonnements, échéances, renouvellements et accès après expiration.','# Abonnements et facturation

Avant toute réponse, vérifier l’espace concerné, le plan, le statut de l’abonnement, la période facturée et la dernière opération de paiement confirmée.

## États usuels
- Actif : abonnement en cours.
- En essai : période d’essai en cours.
- En attente de paiement : opération non encore confirmée.
- En retard : paiement attendu non confirmé.
- Expiré ou annulé : droits associés non actifs selon la politique du plan.

## Expiration et continuité
La politique ElooGo validée prévoit une expiration avec une période de grâce de trois jours. Le site public de l’entreprise est conservé. Ne promettez pas le maintien de fonctions premium au-delà des règles du plan.

Préciser la date, le statut observé et l’action attendue. Ne jamais annoncer qu’un paiement est réussi à partir d’une simple capture d’écran ou d’une page de retour du prestataire.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='abonnements-facturation-et-periode-de-grace');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Accès au compte et sécurité','acces-compte-et-securite','Compte et sécurité','Procédure pour les difficultés de connexion, OTP, MFA et changement d’appareil.','# Accès au compte et sécurité

## Mot de passe oublié
Le parcours attendu est un code à usage unique envoyé par e-mail : le client saisit son adresse, reçoit un code OTP, le vérifie puis définit un nouveau mot de passe. Ne demandez jamais au client de communiquer son mot de passe ou son code OTP.

## Vérification d’identité
Vérifier l’adresse du compte et le contexte. Ne pas communiquer d’informations à une adresse qui n’est pas déjà associée au compte.

## MFA et nouvel appareil
Guider le client vers son e-mail ou son espace sécurisé. Ne pas contourner le contrôle.

## Escalade sécurité
Toute suspicion de connexion non autorisée, fuite de données, changement d’adresse non reconnu ou activité financière suspecte doit être transmise immédiatement au responsable habilité. Ne jamais demander de clé API, secret Cloudflare, clé privée ou jeton d’accès.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='acces-compte-et-securite');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Application mobile et mises à jour','application-mobile-et-mises-a-jour','Applications mobiles','Différence entre mise à jour OTA et nouvelle version native de l’application.','# Application mobile et mises à jour

Les mises à jour de l’application mobile ne nécessitent pas toutes une réinstallation.

## Mise à jour OTA
Une mise à jour OTA peut distribuer des changements JavaScript et ressources compatibles avec la version native déjà installée. Lorsque la mise à jour est publiée et que l’appareil est compatible, l’application peut la récupérer selon sa configuration.

## Nouvelle compilation native
Une nouvelle compilation et installation sont nécessaires lorsqu’un changement touche les éléments natifs, les permissions, les modules natifs ou la version minimale compatible.

Demander la version affichée dans l’application, le modèle d’appareil et l’heure de la dernière ouverture. Vérifier le canal de publication et la compatibilité avant de conseiller une réinstallation.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='application-mobile-et-mises-a-jour');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Calendrier SLA et escalades automatiques','calendrier-sla-et-escalades','Qualité de service','Fonctionnement des délais ouvrés, jours fériés, échéances et alertes SLA.','# Calendrier SLA et escalades

## Calendrier de référence
Le calendrier initial est réglé sur le fuseau Africa/Porto-Novo, du lundi au vendredi, de 08:00 à 17:00. Les administrateurs peuvent modifier le fuseau, les jours ouvrés, les horaires et les jours fériés dans Ressources puis Calendrier SLA.

## Calcul des délais
Les délais sont consommés uniquement pendant les plages ouvrées configurées. Les nuits, jours non travaillés et jours fériés ne sont pas décomptés.

## Niveaux d’escalade
- Niveau 1 : à l’échéance SLA.
- Niveau 2 : après deux heures ouvrées supplémentaires pour la première réponse.
- Niveau 2 : après quatre heures ouvrées supplémentaires pour la résolution.

Le contrôle automatique est exécuté toutes les cinq minutes. Les événements sont enregistrés pour audit et ne doivent pas être recréés manuellement.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='calendrier-sla-et-escalades');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'ElooGo Live : crédits et conversations clients','eloogo-live-credits-et-conversations','ElooGo Live','Accompagnement sur le chat client, les e-mails et l’utilisation des crédits.','# ElooGo Live

ElooGo Live regroupe les outils de communication avec les clients : conversations de chat, échanges e-mail et suivi des crédits.

## Aider un client
- Identifier si la demande concerne le chat, les e-mails clients, les notifications ou les crédits.
- Vérifier l’espace entreprise et l’état du service.
- Pour un message non reçu, vérifier le canal, l’adresse ou la session du client et l’historique.
- Pour un solde de crédits, contrôler les achats confirmés et les consommations enregistrées.

L’achat doit être confirmé par le serveur avant que le solde soit crédité. En cas de refus ou de statut incertain, ne pas demander un second paiement avant vérification.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='eloogo-live-credits-et-conversations');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Espaces entreprise et collaborateurs','espaces-entreprise-et-collaborateurs','Gestion des espaces','Repères pour accompagner les entreprises dans la gestion de leur espace et de leur équipe.','# Espaces entreprise et collaborateurs

ElooGo regroupe plusieurs activités métier dans des espaces adaptés au secteur sélectionné. Les menus et modules disponibles peuvent varier selon l’activité et les droits attribués.

## Diagnostic d’accès
1. Confirmer le nom de l’espace et le compte utilisé.
2. Vérifier si l’utilisateur est propriétaire, administrateur ou membre.
3. Identifier le module concerné et l’action attendue.
4. Vérifier que le rôle possède la permission nécessaire avant de conclure à une anomalie.

## Invitation d’un membre
L’administrateur utilise le parcours d’invitation dans les paramètres de l’équipe. Le destinataire ouvre l’invitation depuis son adresse e-mail et termine les étapes de validation.

Ne jamais partager un compte entre plusieurs personnes. Attribuer le niveau d’accès minimal nécessaire et retirer les accès lorsqu’un collaborateur quitte l’organisation.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='espaces-entreprise-et-collaborateurs');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Messagerie et identité des communications','messagerie-et-identite-des-communications','Communications','Repères pour les e-mails externes, signatures, réponses et pièces jointes.','# Messagerie et identité des communications

Utiliser le fil de conversation existant afin de conserver l’historique. Vérifier le destinataire et l’objet avant l’envoi.

Les e-mails de la plateforme utilisent l’identité centrale configurée par l’administrateur : nom d’expéditeur, logo lorsqu’il est prévu, titre professionnel, formule d’ouverture et signature. Ne pas ajouter une seconde signature si le modèle en ajoute déjà une.

Présenter les pièces jointes sous le message, avec leur nom et un lien d’ouverture. Vérifier le type et la taille autorisés. Ne jamais joindre de données d’un autre client.

Écrire dans un français clair, professionnel et humain. Confirmer la prochaine étape et le délai uniquement lorsqu’il est connu.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='messagerie-et-identite-des-communications');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Paiements et confirmation des transactions','paiements-et-confirmation-des-transactions','Paiements','Diagnostic des paiements d’abonnement, crédits ElooGo Live et commandes de domaine.','# Paiements et confirmation des transactions

## Règle essentielle
Une transaction est considérée comme payée uniquement après confirmation vérifiée par ElooGo côté serveur. Une redirection du navigateur ou une capture d’écran ne suffit pas.

## Diagnostic
1. Identifier le produit payé : abonnement, crédits ElooGo Live ou domaine.
2. Rechercher la référence dans le backoffice.
3. Vérifier le statut et la réception de la confirmation du prestataire.
4. Comparer le montant, la devise et la référence.
5. Si le statut reste incertain, transmettre au responsable paiements sans demander un second paiement.

Ne demandez jamais de code PIN Mobile Money, mot de passe bancaire ou code de validation. Ne modifiez jamais manuellement un paiement sans preuve côté prestataire et validation du responsable.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='paiements-et-confirmation-des-transactions');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Prise en charge et priorisation des demandes','prise-en-charge-et-priorisation','Méthodes du support','Méthode commune pour qualifier, prioriser, affecter et suivre une demande.','# Objectif
Garantir une réponse claire, une affectation traçable et un suivi cohérent jusqu’à la résolution.

## Qualification
1. Lire le message initial et l’historique avant de répondre.
2. Identifier l’espace, le secteur d’activité et la fonctionnalité concernés.
3. Reproduire le problème lorsque cela est possible, sans modifier les données du client.
4. Demander uniquement les précisions nécessaires : page concernée, heure approximative, appareil, message affiché et étapes suivies.

## Priorités
- Urgente : service essentiel indisponible, blocage généralisé ou risque financier/sécurité immédiat.
- Élevée : fonction importante indisponible pour une entreprise ou plusieurs utilisateurs.
- Normale : anomalie limitée avec solution de contournement possible.
- Faible : question d’usage ou amélioration non bloquante.

## Cycle de traitement
Ouverte : à qualifier. En cours : traitement actif. En attente : information externe nécessaire. Résolue : solution apportée et expliquée.

Chaque changement d’agent ou de statut doit être accompagné d’une note utile. Ne jamais clôturer sans expliquer au client ce qui a été fait.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='prise-en-charge-et-priorisation');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Satisfaction client après résolution','satisfaction-client-apres-resolution','Qualité de service','Processus d’envoi et de suivi des évaluations de satisfaction.','# Satisfaction client

Lorsqu’une conversation de support est résolue, ElooGo peut envoyer une invitation de satisfaction au destinataire.

- L’invitation est liée à un jeton sécurisé à usage unique.
- Le client évalue son expérience et peut laisser un commentaire.
- Le tableau Pilotage et SLA présente les invitations, les réponses et la note moyenne.
- Les résultats servent à identifier les problèmes récurrents et les besoins de formation.

Ne sollicitez pas plusieurs évaluations pour la même résolution. Si l’e-mail n’a pas été envoyé, vérifier le statut de l’invitation avant toute nouvelle action.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='satisfaction-client-apres-resolution');

insert into public.eloogo_support_knowledge_articles(title,slug,category,summary,content,status)
select 'Sites publics et domaines personnalisés','sites-publics-et-domaines-personnalises','Sites et domaines','Aide à la configuration des sites publics, domaines et vérifications DNS.','# Sites publics et domaines personnalisés

## Site public
Vérifier que le site est publié, que le bon espace est concerné et que l’adresse testée correspond au domaine configuré. Distinguer une indisponibilité du site d’un problème de navigateur, de cache ou de DNS.

## Domaine personnalisé
1. Confirmer le domaine exact et l’espace auquel il doit être associé.
2. Vérifier les enregistrements DNS demandés dans le backoffice.
3. Attendre la propagation DNS avant de conclure à un échec.
4. Contrôler ensuite l’état du certificat HTTPS et le domaine canonique.

Ne demandez jamais les identifiants du registrar. Le client peut partager les valeurs DNS publiques, mais pas ses mots de passe ou codes de récupération.','published'
where not exists(select 1 from public.eloogo_support_knowledge_articles where slug='sites-publics-et-domaines-personnalises');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Accusé de réception','<p>Bonjour,</p><p>Nous vous remercions pour votre message. Votre demande a bien été prise en compte par notre équipe.</p><p>Nous procédons aux vérifications nécessaires et reviendrons vers vous avec un point précis sur la suite du traitement.</p><p>Cordialement,<br>L’équipe ElooGo</p>',10,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Accusé de réception');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Demande de précisions','<p>Bonjour,</p><p>Afin de poursuivre l’analyse de votre demande, pourriez-vous nous préciser la page ou la fonctionnalité concernée, les étapes effectuées et le moment où le problème s’est produit ?</p><p>Si possible, joignez une capture d’écran en masquant toute information personnelle ou confidentielle.</p><p>Merci pour votre aide.<br>Cordialement,<br>L’équipe ElooGo</p>',20,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Demande de précisions');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Vérification d’un paiement','<p>Bonjour,</p><p>Nous vérifions actuellement le statut de votre transaction auprès de nos systèmes de paiement. Pour votre sécurité, ne communiquez aucun code PIN, mot de passe ou code de validation.</p><p>Nous vous confirmerons le résultat dès que le statut aura été vérifié côté ElooGo. Nous vous invitons à ne pas effectuer un second paiement avant ce contrôle.</p><p>Cordialement,<br>L’équipe ElooGo</p>',30,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Vérification d’un paiement');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Incident en cours de traitement','<p>Bonjour,</p><p>Notre équipe technique poursuit l’analyse de l’incident signalé. Nous avons bien conservé les éléments de votre demande et vous tiendrons informé dès qu’une évolution vérifiée sera disponible.</p><p>Merci pour votre patience et votre compréhension.<br>Cordialement,<br>L’équipe ElooGo</p>',40,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Incident en cours de traitement');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Solution apportée','<p>Bonjour,</p><p>Les vérifications sont terminées et la correction nécessaire a été appliquée. Nous vous invitons à actualiser votre espace puis à vérifier de nouveau la fonctionnalité concernée.</p><p>Si le problème persiste, répondez directement à ce message afin que nous puissions reprendre le suivi.</p><p>Cordialement,<br>L’équipe ElooGo</p>',50,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Solution apportée');

insert into public.eloogo_support_canned_replies(title,body_html,sort_order,active)
select 'Clôture et satisfaction','<p>Bonjour,</p><p>Nous vous confirmons que votre demande est désormais résolue. Merci d’avoir pris le temps de nous transmettre les informations nécessaires.</p><p>Vous recevrez éventuellement une courte invitation pour évaluer votre expérience avec notre équipe. Votre retour nous aide à améliorer continuellement le service.</p><p>Cordialement,<br>L’équipe ElooGo</p>',60,true
where not exists(select 1 from public.eloogo_support_canned_replies where title='Clôture et satisfaction');
