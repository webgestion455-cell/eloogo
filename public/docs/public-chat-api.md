# ElooGo Public Chat API

Base URL: `https://eloogo.app/api/v1`

The API exposes a tenant-scoped REST interface for integrating a business's ElooGo customer chat into a website or application. The business must activate its public chat in ElooGo before using the API.

## 1. Create and revoke keys

Manage keys from an authenticated business session. The caller must have the `settings.manage` permission for the specified tenant. Send the Supabase access token as a Bearer token; never use a service-role key in a browser.

Create a key (the raw key is returned once only):

```http
POST /api/v1/keys
Authorization: Bearer <SUPABASE_ACCESS_TOKEN>
Content-Type: application/json

{
  "tenantId": "<TENANT_UUID>",
  "action": "create",
  "name": "Site vitrine",
  "allowedOrigins": ["https://www.example.com"]
}
```

A successful response contains `data.key`, prefixed `elg_pub_`. Store it securely. The database stores only its SHA-256 hash. Maximum 10 active keys per business. `allowedOrigins` accepts up to 20 exact HTTPS origins (no path or wildcard); local HTTP origins are accepted only for localhost development. For browser use, set the exact origin(s) that will call the API.

List keys (the raw key is never returned again):

```http
GET /api/v1/keys?tenantId=<TENANT_UUID>
Authorization: Bearer <SUPABASE_ACCESS_TOKEN>
```

Revoke a key:

```http
POST /api/v1/keys
Authorization: Bearer <SUPABASE_ACCESS_TOKEN>
Content-Type: application/json

{"tenantId":"<TENANT_UUID>","action":"revoke","keyId":"<KEY_UUID>"}
```

## 2. Authenticate requests

Send the public key in the Authorization header:

```http
Authorization: Bearer elg_pub_<64-hex-characters>
```

Public keys are designed for browser integrations and are **not secrets**. Origin restrictions help control browser use but do not prevent a copied public key from being used by non-browser clients. Do not put private business credentials or privileged server secrets in this key. Revoke and rotate compromised keys.

## 3. Read chat configuration

```http
GET /api/v1/chat
Authorization: Bearer <ELOOGO_PUBLIC_KEY>
```

Returns business name, slug, enabled state, welcome message, accent color, name requirement and an optional short-lived logo URL.

## 4. Start or resume a visitor session

```http
POST /api/v1/chat
Authorization: Bearer <ELOOGO_PUBLIC_KEY>
Content-Type: application/json

{"action":"session","name":"Awa","email":"awa@example.com"}
```

Keep the returned `data.token` in the visitor's session storage and pass it to subsequent calls. A resumed session can include the token: `{"action":"session","token":"<VISITOR_TOKEN>"}`.

## 5. Send a message

```http
POST /api/v1/chat
Authorization: Bearer <ELOOGO_PUBLIC_KEY>
Content-Type: application/json

{"action":"send","token":"<VISITOR_TOKEN>","message":"Bonjour, j'ai une question."}
```

Messages are added to the business's existing ElooGo customer-chat inbox. The API applies a per-visitor rate limiter; rate-limited requests return HTTP 429.

## 6. Read conversation messages

```http
POST /api/v1/chat
Authorization: Bearer <ELOOGO_PUBLIC_KEY>
Content-Type: application/json

{"action":"messages","token":"<VISITOR_TOKEN>"}
```

Returns up to 100 messages for the visitor's current non-resolved conversation.

## Error responses

Errors are JSON objects with a stable `error` code. Common statuses: 400 invalid request, 401 invalid API key/session, 403 origin or scope denied, 404 chat disabled, 409 key limit reached, 422 required visitor name, 429 rate limited, and 500 server-side failure.

## Security and deployment notes

- API keys are tenant-scoped, hashed at rest, revocable, and audited with last-use timestamps.
- Management endpoints require a valid Supabase user access token and `settings.manage` permission for that tenant.
- Public chat must be enabled in the business settings.
- Use HTTPS in production and configure exact allowed origins.
- This API supports public visitor chat configuration, sessions, sending messages, and reading messages. It does not expose business inbox administration or email sending.
