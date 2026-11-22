# Activation de la passerelle e-mail ElooGo

## Architecture

- Brevo est le fournisseur transactionnel principal.
- Amazon SES est le fournisseur secondaire.
- Postmark est retiré de la passerelle.
- Le domaine expéditeur des entreprises est `em.eloogo.app`.
- La file Supabase `email_outbox` et le Cron Cloudflare existant assurent les reprises des erreurs temporaires.

## Secrets et variables Cloudflare

Dans Workers & Pages → eloogo → Settings → Variables and Secrets → Production :

| Nom | Type | Valeur |
|---|---|---|
| `BREVO_API_KEY` | Secret | Clé API v3 Brevo existante |
| `AWS_ACCESS_KEY_ID` | Secret | Access key IAM SES dédiée à l'envoi |
| `AWS_SECRET_ACCESS_KEY` | Secret | Secret access key IAM correspondante |
| `AWS_REGION` | Variable texte | Région AWS dans laquelle l'identité SES est vérifiée, par ex. `eu-west-1` uniquement si c'est la région réellement configurée |
| `EMAIL_PRIMARY_PROVIDER` | Variable texte | `brevo` |
| `EMAIL_PROVIDER_WEBHOOK_SECRET` | Secret | Secret webhook ElooGo déjà généré |

Ne placez jamais les clés dans GitHub, `wrangler.toml` ou le code source. Les secrets doivent être saisis dans l'environnement Production du Worker.

## Brevo webhook

- URL : `https://eloogo.app/api/webhooks/email-provider`
- Type : Transactional email
- Authentification : en-tête personnalisé `x-eloogo-webhook-secret` contenant exactement la valeur de `EMAIL_PROVIDER_WEBHOOK_SECRET`.
- Événements : `request`, `delivered`, `deferred`, `softBounce`, `hardBounce`, `blocked`, `spam`, `invalid`, `error`.
- Ne pas activer le webhook tant que cette route n'est pas déployée en production.

## Amazon SES

1. Vérifier `em.eloogo.app` comme identité SES dans la région AWS retenue.
2. Activer Easy DKIM et publier les trois CNAME DKIM fournis par SES dans Cloudflare DNS.
3. Vérifier l'état Verified de l'identité et que le From utilisé par ElooGo est autorisé.
4. Sortir le compte du Sandbox (production access) avant tout envoi à des destinataires non vérifiés.
5. Créer un utilisateur IAM dédié avec la permission minimale `ses:SendEmail` et `ses:SendRawEmail` si nécessaire.
6. Créer une access key pour cet utilisateur et saisir ses deux valeurs comme secrets Cloudflare.
7. Configurer `AWS_REGION` avec la région de l'identité vérifiée.

L'adaptateur SES utilise l'API SES v2 signée AWS SigV4. Les restrictions 403 d'un fournisseur ne sont pas contournées automatiquement ; les erreurs temporaires et réseau peuvent déclencher le fournisseur secondaire.

## Webhooks et événements SES

Les événements SES ne doivent pas être envoyés vers le même endpoint Brevo tant que le transport SNS/EventBridge et sa validation de signature ne sont pas configurés. La réception SNS doit être ajoutée et testée séparément avant d'activer les notifications SES.

## Réception entrante et DNS historiques

La réception entrante continue d'utiliser Cloudflare Email Routing et son handler actuel. Ne supprimez pas les anciens secrets Sendpository/Resend ni les enregistrements DNS historiques avant vérification complète des flux entrants et sortants.

## Tests avant déploiement

Tester en environnement contrôlé :
- succès Brevo ;
- échec temporaire Brevo puis succès SES ;
- timeout puis bascule ;
- absence de bascule automatique sur erreur 403 ;
- échec des deux fournisseurs et mise en file ;
- OTP, invitation, ElooGo Live, support, pièces jointes ;
- webhook de livraison et rebond.

Ne pas déployer avant exécution réussie de ces tests et vérification du quota GitHub Actions.
