# TikTok Login — configuration Supabase

## Identifiants de l’application TikTok

- Provider identifier Supabase : `custom:tiktok-login`
- Nom affiché : `TikTok`
- Client ID / Client key : `aws9x9yo263wj8bd`
- Client secret : à saisir directement dans Supabase (ne jamais le committer)
- Scope : `user.info.basic`
- Authorization URL : `https://www.tiktok.com/v2/auth/authorize/`
- Token URL : `https://open.tiktokapis.com/v2/oauth/token/`
- User info URL : `https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url`
- Email : optionnel (TikTok ne garantit pas de fournir une adresse e-mail)

## Point de compatibilité à vérifier avant activation

TikTok renvoie les informations du token dans une enveloppe JSON `data` (et non nécessairement dans la structure OAuth standard attendue par tous les fournisseurs Supabase). Son endpoint User Info renvoie également le profil sous `data.user`. La simple création d’un fournisseur OAuth2 générique peut donc échouer à l’échange du code ou à la lecture du profil.

Ne pas considérer le login comme réparé tant qu’un test réel de bout en bout n’a pas confirmé :
1. redirection vers TikTok avec le `client_key` ;
2. retour sur l’URL callback Supabase enregistrée dans TikTok ;
3. échange du code contre le token ;
4. récupération de `open_id` et `display_name` ;
5. création de session Supabase et retour vers `https://eloogo.app/auth`.

## Sécurité

Le client secret doit être ajouté uniquement dans le coffre de secrets Supabase ou dans la configuration sécurisée du fournisseur. Ne jamais le placer dans le frontend, dans GitHub, dans un fichier de configuration versionné ou dans les journaux.

## Références officielles

- TikTok Login Kit Web : https://developers.tiktok.com/docs/en/login-kit-web
- TikTok OAuth token migration : https://developers.tiktok.com/bulletin/migration-guidance-oauth-v1
- TikTok Get User Info : https://developers.tiktok.com/doc/tiktok-api-v2-get-user-info
- Supabase Custom OAuth Providers : https://supabase.com/docs/guides/auth/auth-identity-linking#custom-oauth-providers
