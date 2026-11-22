# Activation de la passerelle e-mail ElooGo

## État des fournisseurs

- **Postmark est le fournisseur prioritaire** dans `wrangler.toml` (`EMAIL_PRIMARY_PROVIDER=postmark`).
- L'API Brevo connectée renvoie actuellement HTTP 403 `permission_denied` et indique que le compte est bloqué pour comportement malveillant. Ne pas mettre Brevo en production avant la levée écrite de cette restriction.
- Le code ne contourne jamais automatiquement un HTTP 403 (suspension ou restriction de compte). Les erreurs 401, 408, 425, 429, 5xx et les timeouts peuvent déclencher le fournisseur secondaire ou la file de reprise.
- Les expéditeurs ElooGo utilisent `no-reply@eloogo.app` et `<slug>@em.eloogo.app`. Le sous-domaine `em.eloogo.app` est déjà présent dans la zone DNS Cloudflare avec les enregistrements d'authentification Brevo.

## Clés à ajouter dans Cloudflare

Dans **Cloudflare → Workers & Pages → eloogo → Settings → Variables and Secrets → Production**, ajouter :

| Nom | Type | Valeur |
|---|---|---|
| `POSTMARK_SERVER_TOKEN` | Secret | Server API Token Postmark |
| `BREVO_API_KEY` | Secret, facultatif | Clé API v3 Brevo, seulement après réactivation du compte |
| `EMAIL_PROVIDER_WEBHOOK_SECRET` | Secret | Secret aléatoire de 32 octets minimum |

La variable `EMAIL_PRIMARY_PROVIDER` est déjà réglée sur `postmark` dans la configuration Worker. Ne pas ajouter les clés dans `[vars]`, dans GitHub ou dans le code source.

Le Worker possède déjà `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`. La passerelle utilise ces paramètres côté serveur uniquement pour écrire et reprendre les messages en échec.

## Créer la clé Postmark

1. Ouvrir [Postmark](https://account.postmarkapp.com/).
2. Créer un compte et valider l'adresse e-mail du propriétaire.
3. Créer un **Server** dédié à ElooGo, avec un **Transactional Message Stream**.
4. Ouvrir **Servers → ElooGo → API Tokens**.
5. Copier le **Server API Token** (pas l'Account API Token).
6. Vérifier le domaine expéditeur `em.eloogo.app` dans **Sender Signatures / Domains** et publier les enregistrements DKIM et Return-Path demandés par Postmark dans Cloudflare DNS.
7. Ajouter le token dans Cloudflare sous `POSTMARK_SERVER_TOKEN`.

## Réactiver Brevo plus tard

L'API Brevo renvoie actuellement 403 pour le compte connecté. Il faut d'abord obtenir de Brevo la levée de la restriction. Ensuite :

1. Ouvrir **Brevo → SMTP & API → API Keys**.
2. Créer une clé API v3 dédiée à ElooGo.
3. Ajouter cette clé comme secret Cloudflare `BREVO_API_KEY`.
4. Conserver `EMAIL_PRIMARY_PROVIDER=postmark` pendant les tests.
5. Après validation réelle de Brevo, basculer `EMAIL_PRIMARY_PROVIDER=brevo` si souhaité.

## Webhooks de livraison

Dans chaque fournisseur activé, configurer l'URL :

`https://eloogo.app/api/webhooks/email-provider`

Ajouter l'en-tête HTTP personnalisé :

`x-eloogo-webhook-secret: <valeur de EMAIL_PROVIDER_WEBHOOK_SECRET>`

Événements à activer :
- Postmark : Delivery, Bounce, SpamComplaint et Transient.
- Brevo : delivered, deferred, softBounce, hardBounce, blocked, spam et invalid.

Le webhook met à jour l'état des e-mails des entreprises, d'ElooGo Live, du support, des communications administratives et de la file d'attente.

## File d'attente et réception

- La table privée `public.email_outbox` et la fonction atomique `claim_email_outbox` sont installées dans Supabase.
- Le Cron Cloudflare existant (toutes les 15 minutes) reprend les messages en attente, avec backoff exponentiel et un maximum de huit tentatives.
- La réception reste traitée par Cloudflare Email Routing et le parseur MIME existant. Le chemin historique `/api/webhooks/sendpository-inbound` est conservé temporairement comme compatibilité avec le Worker e-mail déjà en place ; il ne contacte plus Sendpository. Le secret `SENDPOSITORY_WEBHOOK_SECRET` est uniquement un secret interne de transition, pas une clé d'API d'envoi.

## DNS : nettoyage après validation

Cloudflare DNS contient encore des enregistrements historiques Resend et Sendpository sur `mail.eloogo.app`, `sp.eloogo.app` et certains sélecteurs DKIM. Ne les supprimer qu'après :
1. vérification du domaine Postmark ;
2. test réel d'un OTP, d'une invitation, d'un e-mail client ElooGo Live et d'une réponse support ;
3. confirmation de la réception et des pièces jointes via Cloudflare Email Routing ;
4. vérification des événements de livraison dans les deux fournisseurs.

Le retrait des anciens enregistrements DNS est volontairement différé pour ne pas casser la réception ni la délivrabilité pendant la bascule.


## Idempotence et doublons

La file Supabase impose une clé d'idempotence unique et le worker utilise un verrou atomique `SKIP LOCKED`, ce qui évite deux traitements concurrents du même job. Les statuts sont réconciliés par l'identifiant du fournisseur et les événements webhook sont idempotents. Les charges utiles des e-mails sont effacées dès qu'un job atteint un état terminal et les lignes terminales sont purgées après 30 jours.

Une garantie mathématique « exactement une fois » n'est pas possible si un fournisseur accepte un message puis perd sa réponse HTTP : aucun fournisseur ne garantit ici une déduplication universelle entre deux comptes différents. ElooGo minimise ce risque avec les clés d'idempotence, les identifiants fournisseur, le verrou de file et la réconciliation webhook. Le comportement de reprise est donc *au moins une fois* dans les cas de timeout ambigus.
