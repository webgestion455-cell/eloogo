import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizeTenantPermission } from "@/lib/server/authorization";

type Json = Record<string, any>;
const APP_URL = (process.env.PUBLIC_APP_URL || "https://eloogo.app").replace(/\/$/, "");
const CALLBACK_URL = APP_URL + "/api/social";
const META_VERSION = process.env.META_GRAPH_API_VERSION || "v26.0";
const META_SCOPES = ["public_profile", "pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"];
const META_SOCIAL_LOGIN_CONFIG_ID = (process.env.META_SOCIAL_LOGIN_CONFIG_ID || "").trim();
const META_INSTAGRAM_UNIFIED_CONFIG_ID = (process.env.META_INSTAGRAM_UNIFIED_CONFIG_ID || "").trim();
const TIKTOK_SCOPES = ["user.info.basic", "video.publish"];

// Social Commerce is available only to sectors with a relevant public-facing offer.
const SOCIAL_COMMERCE_SECTORS = new Set(["commerce", "fashion", "restaurant", "hotel", "construction", "school", "clinic"]);
function socialCommerceAllowed(sector: string) {
  return SOCIAL_COMMERCE_SECTORS.has(String(sector || "").trim().toLowerCase());
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
function redirectTo(tenantSlug: string, params: Record<string, string>) {
  const target = new URL(APP_URL + "/app/" + encodeURIComponent(tenantSlug) + "/social");
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return Response.redirect(target.toString(), 303);
}
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
function base64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function unbase64(value: string) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
async function encryptionKey() {
  const secret = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) throw new Error("social_encryption_key_missing");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encryptToken(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(), new TextEncoder().encode(value));
  return "v1." + base64(iv) + "." + base64(new Uint8Array(encrypted));
}
async function decryptToken(value: string) {
  const [version, iv, ciphertext] = value.split(".");
  if (version !== "v1" || !iv || !ciphertext) throw new Error("social_token_invalid");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unbase64(iv) }, await encryptionKey(), unbase64(ciphertext));
  return new TextDecoder().decode(plain);
}
async function readJson(response: Response): Promise<Json> {
  const data = await response.json().catch(() => ({})) as Json;
  if (!response.ok || (data.error && data.error.code !== "ok")) {
    const code = data.error?.code ? String(data.error.code) : "";
    const detail = data.error?.message || data.error_description || data.message || "provider_request_failed";
    const logId = data.error?.log_id || data.error?.logid || "";
    const message = [code, detail, logId ? "log_id=" + logId : ""].filter(Boolean).join(": ");
    throw new Error(String(message).slice(0, 300));
  }
  return data;
}

async function waitForInstagramContainer(apiBase: string, versionPath: string, containerId: string, token: string): Promise<void> {
  // Instagram creates media containers asynchronously. A returned container ID
  // is not proof that Meta has finished fetching and processing the image.
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 2000));
    const status = await readJson(await fetch(
      apiBase + versionPath + "/" + encodeURIComponent(containerId) + "?fields=status_code,status&access_token=" + encodeURIComponent(token)
    ));
    const code = String(status.status_code || "").toUpperCase();
    if (code === "FINISHED") return;
    if (code === "ERROR" || code === "EXPIRED") {
      throw new Error("Instagram media container " + code.toLowerCase() + (status.status ? ": " + String(status.status).slice(0, 180) : ""));
    }
    if (code !== "IN_PROGRESS") {
      throw new Error("Instagram media container returned unexpected status: " + (code || "missing_status"));
    }
  }
  throw new Error("Instagram traite encore la photo. La publication n’a pas été envoyée ; réessayez dans quelques instants.");
}
async function bearerUser(request: Request) {
  const token = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  return error || !data.user ? null : data.user;
}
async function authorizeTenant(request: Request, tenantId: string) {
  const user = await bearerUser(request);
  if (!user) return null;
  const { data: tenant, error } = await db.from("tenants").select("id,slug,name,sector,status,created_by,currency,locale").eq("id", tenantId).maybeSingle();
  if (error || !tenant || tenant.status !== "active" || !socialCommerceAllowed(tenant.sector)) return null;
  const bearerToken = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const allowed = await authorizeTenantPermission(db, bearerToken, user.id, tenantId, "settings.manage");
  return allowed ? { user, tenant } : null;
}
async function saveAccount(input: {
  tenantId: string; provider: "facebook" | "instagram" | "tiktok";
  accountType: "facebook_page" | "facebook_profile" | "instagram_business" | "tiktok_profile";
  externalId: string; name: string; username?: string | null; accessToken: string;
  refreshToken?: string | null; expiresAt?: string | null; scopes: string[];
  connectedBy: string; metadata?: Json;
}) {
  const { data: previous } = await db.from("tenant_social_accounts").select("metadata").eq("tenant_id", input.tenantId).eq("provider", input.provider).eq("external_account_id", input.externalId).maybeSingle();
  const previousMetadata = (previous?.metadata ?? {}) as Json;
  const metadata = { ...previousMetadata, ...(input.metadata ?? {}), publish_enabled: previousMetadata.publish_enabled ?? input.metadata?.publish_enabled ?? false, publish_sources: previousMetadata.publish_sources ?? input.metadata?.publish_sources ?? ["product", "menu_item", "room", "service"] };
  const { error } = await db.from("tenant_social_accounts").upsert({
    tenant_id: input.tenantId, provider: input.provider, account_type: input.accountType,
    external_account_id: input.externalId, account_name: input.name, username: input.username ?? null,
    access_token_ciphertext: await encryptToken(input.accessToken),
    refresh_token_ciphertext: input.refreshToken ? await encryptToken(input.refreshToken) : null,
    token_expires_at: input.expiresAt ?? null, scopes: input.scopes, status: "active",
    connected_by: input.connectedBy, connected_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    disconnected_at: null, metadata,
  }, { onConflict: "tenant_id,provider,external_account_id" });
  if (error) throw new Error("social_account_save_failed");
}
async function usableAccessToken(account: Json): Promise<string> {
  let token = await decryptToken(String(account.access_token_ciphertext));
  if (account.provider !== "tiktok" || !account.token_expires_at || new Date(account.token_expires_at).getTime() > Date.now() + 5 * 60_000) return token;
  if (!account.refresh_token_ciphertext) throw new Error("social_token_expired_reconnect_required");
  const sandbox = account.metadata?.auth_environment === "sandbox";
  const clientKey = sandbox ? process.env.TIKTOK_SANDBOX_CLIENT_KEY : process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = sandbox ? process.env.TIKTOK_SANDBOX_CLIENT_SECRET : process.env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) throw new Error(sandbox ? "tiktok_sandbox_credentials_missing" : "tiktok_credentials_missing");
  const refreshToken = await decryptToken(String(account.refresh_token_ciphertext));
  const refreshed = await readJson(await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: refreshToken }),
  }));
  const data = refreshed.data ?? refreshed;
  if (!data.access_token) throw new Error("social_token_refresh_failed_reconnect_required");
  token = String(data.access_token);
  const patch: Json = {
    access_token_ciphertext: await encryptToken(token),
    token_expires_at: new Date(Date.now() + Number(data.expires_in || 86400) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (data.refresh_token) patch.refresh_token_ciphertext = await encryptToken(String(data.refresh_token));
  await db.from("tenant_social_accounts").update(patch).eq("id", account.id).eq("tenant_id", account.tenant_id);
  return token;
}
async function callback(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!state) return new Response("Invalid OAuth state", { status: 400 });

  // Instagram sign-in is a separate first-party authentication intent. The
  // short-lived HttpOnly cookie prevents this callback from being confused
  // with the authenticated tenant social-account connection flow.
  const authCookie = (request.headers.get("cookie") || "").split(";")
    .map((part) => part.trim()).find((part) => part.startsWith("eloogo_instagram_auth_state="))
    ?.slice("eloogo_instagram_auth_state=".length);
  if (authCookie && authCookie === state) {
    const clearCookie = "eloogo_instagram_auth_state=; Path=/api/social; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
    const authRedirect = (params: Record<string, string>) => {
      const target = new URL(APP_URL + "/auth");
      for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
      const response = Response.redirect(target.toString(), 303);
      response.headers.append("Set-Cookie", clearCookie);
      response.headers.set("Cache-Control", "no-store");
      return response;
    };
    const providerError = url.searchParams.get("error_description") || url.searchParams.get("error");
    if (providerError || !code) return authRedirect({ instagram_error: "cancelled" });
    try {
      const appId = process.env.META_SOCIAL_APP_ID;
      const appSecret = process.env.META_SOCIAL_APP_SECRET;
      if (!appId || !appSecret || !META_INSTAGRAM_UNIFIED_CONFIG_ID) throw new Error("meta_instagram_unified_configuration_missing");
      const exchangeUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/oauth/access_token");
      exchangeUrl.search = new URLSearchParams({
        client_id: appId, client_secret: appSecret, redirect_uri: CALLBACK_URL, code,
      }).toString();
      const tokenData = await readJson(await fetch(exchangeUrl));
      const accessToken = String(tokenData.access_token || "");
      if (!accessToken) throw new Error("meta_instagram_token_missing");
      const accountsUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/me/assigned_instagram_accounts");
      accountsUrl.search = new URLSearchParams({
        fields: "id,username", limit: "100", access_token: accessToken,
      }).toString();
      const accounts = await readJson(await fetch(accountsUrl));
      const instagramAccount = (accounts.data ?? []).find((item: Json) => item?.id);
      if (!instagramAccount) return authRedirect({ instagram_error: "professional_account_required" });

      const instagramUserId = String(instagramAccount.id);
      const username = String(instagramAccount.username || "");
      const { data: linked, error: linkedError } = await (db as any).from("instagram_auth_identities")
        .select("user_id").eq("instagram_user_id", instagramUserId).maybeSingle();
      if (linkedError) throw new Error("instagram_identity_lookup_failed");
      if (linked?.user_id) {
        const { data: userData, error: userError } = await db.auth.admin.getUserById(linked.user_id);
        if (userError || !userData.user?.email) throw new Error("instagram_identity_account_unavailable");
        const { data: magic, error: magicError } = await db.auth.admin.generateLink({
          type: "magiclink", email: userData.user.email,
        });
        const tokenHash = magic?.properties?.hashed_token;
        if (magicError || !tokenHash) throw new Error("instagram_session_creation_failed");
        return authRedirect({ instagram_token: String(tokenHash) });
      }

      const { data: pending, error: pendingError } = await (db as any).from("instagram_auth_pending").insert({
        instagram_user_id: instagramUserId,
        username: username || null,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      }).select("id").single();
      if (pendingError || !pending?.id) throw new Error("instagram_pending_creation_failed");
      return authRedirect({ instagram_pending: String(pending.id), instagram_username: username });
    } catch (error) {
      console.error("[instagram sign-in callback]", error);
      return authRedirect({ instagram_error: "temporarily_unavailable" });
    }
  }

  const stateHash = await sha(state);
  const { data: stateRow, error: stateError } = await db.from("tenant_social_oauth_states")
    .select("state_hash,tenant_id,user_id,provider,expires_at,consumed_at")
    .eq("state_hash", stateHash).maybeSingle();
  if (stateError || !stateRow || stateRow.consumed_at || new Date(stateRow.expires_at).getTime() < Date.now()) {
    return new Response("OAuth session expired. Return to ElooGo and reconnect.", { status: 400 });
  }
  const { data: consumed } = await db.from("tenant_social_oauth_states").update({ consumed_at: new Date().toISOString() })
    .eq("state_hash", stateHash).is("consumed_at", null).select("state_hash").maybeSingle();
  if (!consumed) return new Response("OAuth state already used.", { status: 400 });
  const { data: tenant } = await db.from("tenants").select("slug").eq("id", stateRow.tenant_id).maybeSingle();
  const slug = tenant?.slug || "";
  const providerError = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (providerError || !code) return redirectTo(slug, { social_error: "authorization_cancelled" });

  try {
    if (stateRow.provider === "instagram") {
      const appId = process.env.META_SOCIAL_APP_ID;
      const appSecret = process.env.META_SOCIAL_APP_SECRET;
      if (!appId || !appSecret || !META_INSTAGRAM_UNIFIED_CONFIG_ID) throw new Error("meta_instagram_unified_configuration_missing");

      // Unified Login returns a Business Integration System User token.
      // Unlike legacy Facebook Login, it does not use fb_exchange_token and
      // Instagram assets are discovered through assigned_instagram_accounts.
      const exchangeUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/oauth/access_token");
      exchangeUrl.search = new URLSearchParams({
        client_id: appId, client_secret: appSecret, redirect_uri: CALLBACK_URL, code,
      }).toString();
      const tokenData = await readJson(await fetch(exchangeUrl));
      const systemUserToken = String(tokenData.access_token || "");
      if (!systemUserToken) throw new Error("meta_unified_login_token_invalid");

      const accountsUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/me/assigned_instagram_accounts");
      accountsUrl.search = new URLSearchParams({
        fields: "id,username,profile_picture_url",
        limit: "100",
        access_token: systemUserToken,
      }).toString();
      const accounts = await readJson(await fetch(accountsUrl));
      const tokenExpiresAt = Number(tokenData.expires_in) > 0
        ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString()
        : null;
      const candidateExpiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
      let detected = 0;

      for (const ig of (accounts.data ?? []) as Json[]) {
        if (!ig.id) continue;
        const username = String(ig.username || "");
        const { error: instagramCandidateError } = await db.from("tenant_social_oauth_candidates").upsert({
          tenant_id: stateRow.tenant_id, state_hash: stateHash, provider: "instagram", account_type: "instagram_business",
          external_account_id: String(ig.id), account_name: username ? "@" + username : "Compte Instagram professionnel",
          username: username || null, access_token_ciphertext: await encryptToken(systemUserToken),
          scopes: ["instagram_basic", "instagram_content_publish", "instagram_manage_comments", "instagram_manage_messages"],
          created_by: stateRow.user_id, expires_at: candidateExpiresAt,
          metadata: {
            picture_url: ig.profile_picture_url ?? null,
            auth_method: "meta_unified_login",
            token_expires_at: tokenExpiresAt,
            publishing_supported: true,
            requires_facebook_page: false,
          },
        }, { onConflict: "state_hash,provider,external_account_id" });
        if (instagramCandidateError) throw new Error("meta_instagram_candidate_save_failed");
        detected++;
      }
      if (!detected) return redirectTo(slug, { social_error: "no_eligible_meta_accounts" });
      return redirectTo(slug, { social_selection: "meta" });
    }

    if (stateRow.provider === "facebook") {
      const appId = process.env.META_SOCIAL_APP_ID;
      const appSecret = process.env.META_SOCIAL_APP_SECRET;
      if (!appId || !appSecret) throw new Error("meta_credentials_missing");
      const exchangeUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/oauth/access_token");
      exchangeUrl.search = new URLSearchParams({ client_id: appId, client_secret: appSecret, redirect_uri: CALLBACK_URL, code }).toString();
      const shortToken = await readJson(await fetch(exchangeUrl));
      const longUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/oauth/access_token");
      longUrl.search = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: shortToken.access_token }).toString();
      const longToken = await readJson(await fetch(longUrl));
      // Facebook's standard public_profile permission can identify the signed-in
      // personal profile. Meta does not permit publishing to personal timelines,
      // so this candidate is stored as identity-only and guarded server-side.
      const profileUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/me");
      profileUrl.search = new URLSearchParams({
        fields: "id,name,picture.type(large)",
        access_token: String(longToken.access_token),
      }).toString();
      const personalProfile = await readJson(await fetch(profileUrl));
      let detected = 0;
      if (personalProfile.id) {
        const { error: profileCandidateError } = await db.from("tenant_social_oauth_candidates").upsert({
          tenant_id: stateRow.tenant_id, state_hash: stateHash, provider: "facebook", account_type: "facebook_profile",
          external_account_id: String(personalProfile.id), account_name: String(personalProfile.name || "Profil Facebook"),
          access_token_ciphertext: await encryptToken(String(longToken.access_token)),
          scopes: ["public_profile"], created_by: stateRow.user_id, expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
          metadata: { picture_url: personalProfile.picture?.data?.url ?? null, publishing_supported: false, identity_only: true },
        }, { onConflict: "state_hash,provider,external_account_id" });
        if (profileCandidateError) throw new Error("meta_profile_candidate_save_failed");
        detected++;
      }
      const accountsUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/me/accounts");
      accountsUrl.search = new URLSearchParams({ fields: "id,name,access_token,tasks,category,picture{url},instagram_business_account{id,username,profile_picture_url}", limit: "100", access_token: longToken.access_token }).toString();
      const accounts = await readJson(await fetch(accountsUrl));
      const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
      for (const page of (accounts.data ?? []) as Json[]) {
        if (!page.id || !page.access_token) continue;
        const pageId = String(page.id);
        const pageName = String(page.name || "Page Facebook");
        const pageToken = String(page.access_token);
        const { error: pageCandidateError } = await db.from("tenant_social_oauth_candidates").upsert({
          tenant_id: stateRow.tenant_id, state_hash: stateHash, provider: "facebook", account_type: "facebook_page",
          external_account_id: pageId, account_name: pageName, access_token_ciphertext: await encryptToken(pageToken),
          scopes: META_SCOPES, created_by: stateRow.user_id, expires_at: expiresAt,
          metadata: { tasks: page.tasks ?? [], category: page.category ?? null, picture_url: page.picture?.data?.url ?? null },
        }, { onConflict: "state_hash,provider,external_account_id" });
        if (pageCandidateError) throw new Error("meta_page_candidate_save_failed");
        detected++;
        // Meta may omit the linked Instagram edge from the /me/accounts
        // projection for some Page access-token combinations. Resolve it once
        // per Page as a fallback so linked Professional accounts are not missed.
        let ig = page.instagram_business_account as Json | undefined;
        if (!ig?.id) {
          try {
            const instagramUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/" + encodeURIComponent(pageId));
            instagramUrl.search = new URLSearchParams({
              fields: "instagram_business_account{id,username,profile_picture_url}",
              access_token: pageToken,
            }).toString();
            const pageDetails = await readJson(await fetch(instagramUrl));
            ig = pageDetails.instagram_business_account as Json | undefined;
          } catch (instagramLookupError) {
            console.warn("[social instagram linked account lookup]", pageId, instagramLookupError);
          }
        }
        if (ig?.id) {
          const { error: instagramCandidateError } = await db.from("tenant_social_oauth_candidates").upsert({
            tenant_id: stateRow.tenant_id, state_hash: stateHash, provider: "instagram", account_type: "instagram_business",
            external_account_id: String(ig.id), account_name: String(ig.username || pageName),
            username: ig.username ? String(ig.username) : null, access_token_ciphertext: await encryptToken(pageToken),
            scopes: META_SCOPES, created_by: stateRow.user_id, expires_at: expiresAt,
            metadata: { facebook_page_id: pageId, facebook_page_name: pageName, picture_url: ig.profile_picture_url ?? null },
          }, { onConflict: "state_hash,provider,external_account_id" });
          if (instagramCandidateError) throw new Error("meta_instagram_candidate_save_failed");
          detected++;
        }
      }
      if (!detected) return redirectTo(slug, { social_error: "no_eligible_meta_accounts" });
      return redirectTo(slug, { social_selection: "meta" });
    }

    const sandbox = state.endsWith(".sandbox");
    const clientKey = sandbox ? process.env.TIKTOK_SANDBOX_CLIENT_KEY : process.env.TIKTOK_CLIENT_KEY;
    const clientSecret = sandbox ? process.env.TIKTOK_SANDBOX_CLIENT_SECRET : process.env.TIKTOK_CLIENT_SECRET;
    if (!clientKey || !clientSecret) throw new Error(sandbox ? "tiktok_sandbox_credentials_missing" : "tiktok_credentials_missing");
    const tokenResponse = await readJson(await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: CALLBACK_URL }),
    }));
    const tokenData = tokenResponse.data ?? tokenResponse;
    const userResponse = await readJson(await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url", {
      headers: { Authorization: "Bearer " + tokenData.access_token },
    }));
    const profile = userResponse.data?.user ?? {};
    await saveAccount({
      tenantId: stateRow.tenant_id, provider: "tiktok", accountType: "tiktok_profile",
      externalId: String(tokenData.open_id || profile.open_id), name: String(profile.display_name || profile.username || "TikTok"),
      username: profile.username ? String(profile.username) : null, accessToken: String(tokenData.access_token),
      refreshToken: tokenData.refresh_token ? String(tokenData.refresh_token) : null,
      expiresAt: tokenData.expires_in ? new Date(Date.now() + Number(tokenData.expires_in) * 1000).toISOString() : null,
      scopes: String(tokenData.scope || "").split(",").filter(Boolean), connectedBy: stateRow.user_id,
      metadata: { avatar_url: profile.avatar_url ?? null, refresh_expires_in: tokenData.refresh_expires_in ?? null, auth_environment: sandbox ? "sandbox" : "production" },
    });
    return redirectTo(slug, { social_connected: "tiktok" });
  } catch (error) {
    console.error("[social oauth callback]", error);
    return redirectTo(slug, { social_error: error instanceof Error ? error.message : "connection_failed" });
  }
}
async function listAccounts(request: Request, tenantId: string) {
  const auth = await authorizeTenant(request, tenantId);
  if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
  const [{ data: accounts, error }, { data: posts, error: postError }] = await Promise.all([
    db.from("tenant_social_accounts").select("id,tenant_id,provider,account_type,external_account_id,account_name,username,access_token_ciphertext,refresh_token_ciphertext,token_expires_at,scopes,status,connected_at,disconnected_at,metadata").eq("tenant_id", tenantId).eq("status", "active").order("provider").order("account_name"),
    db.from("tenant_social_publications").select("id,provider,social_account_id,source_type,source_id,caption,destination_url,external_post_id,external_post_url,status,error_code,scheduled_at,published_at,created_at").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(30),
  ]);
  if (error || postError) return json({ error: "social_data_unavailable" }, 500);
  let publications = (posts ?? []) as Json[];
  for (const post of publications.filter((item) => item.provider === "tiktok" && item.status === "publishing" && item.external_post_id).slice(0, 10)) {
    const account = (accounts ?? []).find((item: Json) => item.id === post.social_account_id);
    if (!account || account.status !== "active") continue;
    try {
      const token = await usableAccessToken(account as Json);
      const statusResult = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/status/fetch/", {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ publish_id: post.external_post_id }),
      }));
      const status = String(statusResult.data?.status || "");
      if (status === "PUBLISH_COMPLETE" || status === "FAILED") {
        const postIds = Array.isArray(statusResult.data?.publicaly_available_post_id)
          ? statusResult.data.publicaly_available_post_id
          : [];
        const postId = postIds.length ? String(postIds[0]) : "";
        let username = String(account.metadata?.creator_info?.creator_username || account.username || "").replace(/^@/, "").trim();
        if (!username) {
          const creatorInfo = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
            method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" }, body: "{}",
          }));
          username = String(creatorInfo.data?.creator_username || "").replace(/^@/, "").trim();
        }
        const tiktokUrl = postId && username
          ? "https://www.tiktok.com/@" + encodeURIComponent(username) + "/video/" + encodeURIComponent(postId)
          : username ? "https://www.tiktok.com/@" + encodeURIComponent(username) : null;
        const patch: Json = status === "PUBLISH_COMPLETE"
          ? { status: "published", published_at: new Date().toISOString(), error_code: null, ...(tiktokUrl ? { external_post_url: tiktokUrl } : {}) }
          : { status: "failed", error_code: String(statusResult.data?.fail_reason || "tiktok_publish_failed").slice(0, 120) };
        await db.from("tenant_social_publications").update(patch).eq("id", post.id).eq("tenant_id", tenantId);
        post.status = patch.status;
        post.error_code = patch.error_code;
        if (patch.published_at) post.published_at = patch.published_at;
        if (patch.external_post_url) post.external_post_url = patch.external_post_url;
      }
    } catch (error) {
      console.warn("[social tiktok publish status]", error);
    }
  }
  const safePublications = publications.map((post) => {
    const safe = { ...post };
    delete safe.social_account_id;
    delete safe.external_post_id;
    return safe;
  });
  const safeAccounts = await Promise.all((accounts ?? []).map(async (account: Json) => {
    let options = Array.isArray(account.metadata?.privacy_level_options) ? account.metadata.privacy_level_options as string[] : [];
    let creatorInfo = account.metadata?.creator_info ?? null;
    if (account.provider === "tiktok" && account.status === "active") {
      try {
        const token = await usableAccessToken(account);
        const creator = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
          method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" }, body: "{}",
        }));
        options = Array.isArray(creator.data?.privacy_level_options) ? creator.data.privacy_level_options : [];
        creatorInfo = { creator_nickname: creator.data?.creator_nickname ?? null, creator_username: creator.data?.creator_username ?? null, creator_can_post: creator.data?.creator_can_post !== false, comment_disabled: Boolean(creator.data?.comment_disabled), duet_disabled: Boolean(creator.data?.duet_disabled), stitch_disabled: Boolean(creator.data?.stitch_disabled), max_video_post_duration_sec: Number(creator.data?.max_video_post_duration_sec ?? 600) };
        const metadata = { ...(account.metadata ?? {}), privacy_level_options: options, creator_info: creatorInfo, creator_info_checked_at: new Date().toISOString() };
        await db.from("tenant_social_accounts").update({ metadata, updated_at: new Date().toISOString() }).eq("id", account.id).eq("tenant_id", tenantId);
      } catch (error) {
        console.warn("[social tiktok creator info]", error);
      }
    }
    const safe = { ...account };
    const publishEnabled = account.account_type !== "facebook_profile" && account.metadata?.publish_enabled !== false;
    const pictureUrl = account.metadata?.picture_url ?? null;
    delete safe.access_token_ciphertext;
    delete safe.refresh_token_ciphertext;
    delete safe.tenant_id;
    delete safe.metadata;
    const publishSources = Array.isArray(account.metadata?.publish_sources) ? account.metadata.publish_sources : ["product", "menu_item", "room", "service"];
    return { ...safe, privacy_level_options: options, creator_info: creatorInfo, publish_enabled: publishEnabled, publish_sources: publishSources, picture_url: pictureUrl };
  }));
  const { data: candidates, error: candidateError } = await db.from("tenant_social_oauth_candidates")
    .select("id,provider,account_type,account_name,username,metadata,expires_at")
    .eq("tenant_id", tenantId).gt("expires_at", new Date().toISOString()).order("provider").order("account_name");
  if (candidateError) return json({ error: "social_candidates_unavailable" }, 500);
  const safeCandidates = (candidates ?? []).map((candidate: Json) => ({
    id: candidate.id, provider: candidate.provider, account_type: candidate.account_type,
    account_name: candidate.account_name, username: candidate.username,
    picture_url: candidate.metadata?.picture_url ?? null, category: candidate.metadata?.category ?? null,
    facebook_page_name: candidate.metadata?.facebook_page_name ?? null,
  }));
  return json({ accounts: safeAccounts, publications: safePublications, candidates: safeCandidates });
}
function mediaUrl(value: unknown, tenantId: string): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const raw = value.trim();
  if (raw.startsWith("https://")) return raw;
  if (raw.startsWith("/api/public/media/")) return APP_URL + raw;
  if (raw.startsWith(tenantId + "/")) return APP_URL + "/api/public/media/" + raw;
  return "";
}
async function publish(request: Request, body: Json) {
  const parsed = z.object({
    tenantId: z.string().uuid(), accountId: z.string().uuid(),
    sourceType: z.enum(["product", "menu_item", "room", "service", "site"]).default("product"),
    productId: z.string().uuid().optional(),
    recordId: z.string().uuid().optional(),
    menuItemId: z.string().uuid().optional(),
    caption: z.string().trim().max(2200).optional(),
    privacyLevel: z.enum(["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"]).optional(),
    consent: z.boolean().optional(), allowComment: z.boolean().optional(), allowDuet: z.boolean().optional(), allowStitch: z.boolean().optional(),
    commercialDisclosure: z.boolean().optional(), brandOrganicToggle: z.boolean().optional(), brandContentToggle: z.boolean().optional(),
    autoSync: z.boolean().optional(),
  }).safeParse(body);
  if (!parsed.success || (parsed.data.sourceType === "product" && !parsed.data.productId) || (["room", "service"].includes(parsed.data.sourceType) && !parsed.data.recordId) || (parsed.data.sourceType === "menu_item" && !parsed.data.menuItemId)) return json({ error: "invalid_request" }, 400);
  const auth = await authorizeTenant(request, parsed.data.tenantId);
  if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
  const { data: account, error: accountError } = await db.from("tenant_social_accounts")
    .select("*").eq("id", parsed.data.accountId).eq("tenant_id", parsed.data.tenantId).eq("status", "active").maybeSingle();
  if (accountError || !account) return json({ error: "social_account_not_found" }, 404);
  if (account.account_type === "facebook_profile") return json({ error: "facebook_personal_profile_read_only" }, 403);
   if (account.provider === "tiktok" && parsed.data.autoSync) return json({ error: "tiktok_requires_explicit_user_consent", message: "TikTok exige une validation manuelle avant chaque publication." }, 403);
   if (account.provider === "tiktok" && parsed.data.consent !== true) return json({ error: "tiktok_explicit_consent_required", message: "Confirmez votre accord avant d’envoyer ce contenu à TikTok." }, 422);
  // Manual publication remains available for every connected destination. These flags
  // govern background auto-sync only, never an explicit user publish action.
  if (parsed.data.autoSync && account.metadata?.publish_enabled === false) return json({ error: "social_destination_not_enabled" }, 403);
  if (parsed.data.autoSync && parsed.data.sourceType !== "site" && Array.isArray(account.metadata?.publish_sources) && !account.metadata.publish_sources.includes(parsed.data.sourceType)) return json({ error: "social_destination_source_not_enabled" }, 403);

  let sourceType: "product" | "menu_item" | "room" | "service" | "site" = parsed.data.sourceType;
  let sourceId: string | null = null;
  let sourceTitle = auth.tenant.name;
  let destinationUrl = APP_URL + "/s/" + encodeURIComponent(auth.tenant.slug);
  let imageUrl = "";
  let defaultCaption = auth.tenant.name + "\n\nDécouvrez notre site";
  let metadata: Json = { source_title: auth.tenant.name };

  if (["product", "room", "service"].includes(sourceType)) {
    const expectedSector = sourceType === "product" ? ["commerce", "fashion", "restaurant"] : sourceType === "room" ? ["hotel"] : ["clinic"];
    if (!expectedSector.includes(auth.tenant.sector)) return json({ error: "social_record_publication_not_available_for_sector" }, 403);
    const recordId = sourceType === "product" ? parsed.data.productId! : parsed.data.recordId!;
    const { data: record, error: recordError } = await db.from("records")
      .select("id,title,amount,data,is_public,status").eq("id", recordId)
      .eq("tenant_id", parsed.data.tenantId).eq("kind", sourceType).maybeSingle();
    if (recordError) return json({ error: "social_record_lookup_failed" }, 500);
    if (!record || !record.is_public || ["archived", "inactive", "unavailable"].includes(String(record.status || "").toLowerCase()) || (sourceType === "room" && String(record.status || "").toLowerCase() !== "disponible")) return json({ error: "social_record_not_public_or_available" }, 422);
    const data = (record.data && typeof record.data === "object" ? record.data : {}) as Json;
    sourceId = String(record.id);
    sourceTitle = String(record.title || auth.tenant.name);
    if (sourceType === "product") destinationUrl = APP_URL + "/s/" + encodeURIComponent(auth.tenant.slug) + "?product=" + encodeURIComponent(record.id);
    if (sourceType === "room" || sourceType === "service") destinationUrl = APP_URL + "/s/" + encodeURIComponent(auth.tenant.slug) + "?recordKind=" + sourceType + "&recordId=" + encodeURIComponent(record.id) + "#social-record-" + encodeURIComponent(record.id);
    imageUrl = mediaUrl(data.image || data.image_url, auth.tenant.id);
    metadata = { source_title: sourceTitle, source_kind: sourceType };
    const amount = record.amount != null ? new Intl.NumberFormat(auth.tenant.locale === "fr" ? "fr-FR" : auth.tenant.locale || "fr-FR", { style: "currency", currency: auth.tenant.currency || "XOF", maximumFractionDigits: ["XOF", "XAF"].includes(auth.tenant.currency || "XOF") ? 0 : 2 }).format(Number(record.amount)) : "";
    defaultCaption = [sourceTitle, data.description, amount].filter(Boolean).join("\n\n");
  } else if (sourceType === "menu_item") {
    if (auth.tenant.sector !== "restaurant") return json({ error: "social_menu_publication_not_available_for_sector" }, 403);
    const { data: item, error: itemError } = await db.from("menu_items").select("id,name,description,price,image_url,available").eq("id", parsed.data.menuItemId!).eq("tenant_id", parsed.data.tenantId).maybeSingle();
    if (itemError) return json({ error: "menu_item_lookup_failed" }, 500);
    if (!item || !item.available) return json({ error: "menu_item_not_available" }, 422);
    sourceId = String(item.id);
    sourceTitle = String(item.name || auth.tenant.name);
    imageUrl = mediaUrl(item.image_url, auth.tenant.id);
    metadata = { menu_item_name: sourceTitle };
    const price = new Intl.NumberFormat(auth.tenant.locale === "fr" ? "fr-FR" : auth.tenant.locale || "fr-FR", { style: "currency", currency: auth.tenant.currency || "XOF", maximumFractionDigits: ["XOF", "XAF"].includes(auth.tenant.currency || "XOF") ? 0 : 2 }).format(Number(item.price || 0));
    defaultCaption = [sourceTitle, item.description, price].filter(Boolean).join("\n\n");
    // Link directly to the visible restaurant menu page and exact dish anchor.
    // Visitors land on Notre carte with the published dish already in view.
    const { data: publishedSite } = await db.from("sites").select("published")
      .eq("tenant_id", auth.tenant.id).not("published", "is", null).maybeSingle();
    const published = (publishedSite?.published && typeof publishedSite.published === "object" ? publishedSite.published : {}) as Json;
    const siteContent = (published.content && typeof published.content === "object" ? published.content : published) as Json;
    const sections = Array.isArray(siteContent.sections) ? siteContent.sections as Json[] : [];
    const menuSection = sections.find((section) => section.type === "menu" && section.visible !== false) ?? sections.find((section) => section.type === "menu");
    const menuPagePath = menuSection?.id ? "/" + encodeURIComponent(String(menuSection.id)) : "";
    // The destination URL identifies the exact dish; Facebook receives the dish photo directly.
    // The landing page then forwards visitors to Notre carte and this dish.
    destinationUrl = APP_URL + "/s/" + encodeURIComponent(auth.tenant.slug) + "?menuItem=" + encodeURIComponent(item.id) + "#menu-item-" + encodeURIComponent(item.id);
  } else {
    const { data: site, error: siteError } = await db.from("sites").select("published")
      .eq("tenant_id", parsed.data.tenantId).not("published", "is", null).maybeSingle();
    if (siteError) return json({ error: "site_lookup_failed" }, 500);
    if (!site?.published) return json({ error: "site_not_published" }, 422);
    const published = site.published as Json;
    const content = (published.content && typeof published.content === "object" ? published.content : published) as Json;
    const brand = (content.brand && typeof content.brand === "object" ? content.brand : {}) as Json;
    const hero = (content.hero && typeof content.hero === "object" ? content.hero : {}) as Json;
    sourceTitle = String(brand.name || auth.tenant.name);
    imageUrl = mediaUrl(hero.image || brand.logoUrl, auth.tenant.id);
    metadata = { source_title: sourceTitle };
    defaultCaption = [sourceTitle, brand.tagline, hero.title, hero.subtitle].filter(Boolean).join("\n\n");
  }

  const sourceFingerprint = await sha(JSON.stringify({ sourceType, sourceId, sourceTitle, defaultCaption, imageUrl, destinationUrl }));
  const { data: recentPublications } = await db.from("tenant_social_publications").select("id,metadata,status,external_post_id,external_post_url").eq("tenant_id", auth.tenant.id).eq("social_account_id", account.id).eq("source_type", sourceType).eq("source_id", sourceId).order("created_at", { ascending: false }).limit(20);
  if (parsed.data.autoSync && (recentPublications ?? []).some((item: Json) => item.metadata?.source_fingerprint === sourceFingerprint && item.status !== "failed")) return json({ publication: { provider: account.provider, status: "already_synced", skipped: true } }, 200);
  metadata = { ...metadata, source_fingerprint: sourceFingerprint, source_image_url: imageUrl || null, auto_sync: parsed.data.autoSync === true };
  const trackingUrl = new URL(destinationUrl);
  trackingUrl.searchParams.set("utm_source", String(account.provider));
  trackingUrl.searchParams.set("utm_medium", "social");
  trackingUrl.searchParams.set("utm_campaign", "eloogo_social_commerce");
  if (sourceType !== "site" && imageUrl) trackingUrl.searchParams.set("socialImage", sourceFingerprint.slice(0, 12));
  destinationUrl = trackingUrl.toString();
  // TikTok treats URL fragments as hashtag-like text in captions. Keep the
  // canonical order URL clean; organic Direct Post captions cannot create a
  // clickable commerce button, so direct buyers to the profile link instead.
  if (account.provider === "tiktok") {
    const cleanUrl = new URL(destinationUrl);
    cleanUrl.hash = "";
    destinationUrl = cleanUrl.toString();
  }
  const actionText = auth.tenant.sector === "restaurant" ? "🍽️ Commandez maintenant" : auth.tenant.sector === "hotel" ? "🛏️ Réservez votre chambre" : auth.tenant.sector === "clinic" ? "🩺 Prenez rendez-vous" : auth.tenant.sector === "construction" ? "🏗️ Demandez un devis" : auth.tenant.sector === "school" ? "🎓 Découvrez nos programmes et préinscrivez-vous" : "🛍️ Achetez maintenant";
  const hashtagSet = auth.tenant.sector === "restaurant" ? "#Restaurant #MenuDuJour #CommandeEnLigne" : auth.tenant.sector === "hotel" ? "#Hôtel #Séjour #Réservation" : auth.tenant.sector === "clinic" ? "#Santé #Clinique #RendezVous" : auth.tenant.sector === "construction" ? "#Construction #BTP #Devis" : auth.tenant.sector === "school" ? "#Éducation #Formation #Préinscription" : auth.tenant.sector === "fashion" ? "#Mode #Style #NouvelleCollection" : "#Boutique #Shopping #Nouveauté";
  const destinationCallout = account.provider === "instagram"
    ? actionText + " — lien en bio : " + destinationUrl
    : account.provider === "tiktok"
      ? ""
      : actionText + " : " + destinationUrl;
  const suppliedCaption = parsed.data.caption?.trim();
  const generatedCaption = account.provider === "tiktok"
    ? defaultCaption.slice(0, 2200)
    : [defaultCaption.slice(0, 1500), destinationCallout, hashtagSet, "#ElooGo"].filter(Boolean).join("\n\n").slice(0, 2200);
  // TikTok requires all preset caption text to remain visible and editable.
  // Do not silently append URLs, promotional callouts, or hidden hashtags.
  const caption = account.provider === "tiktok"
    ? (suppliedCaption || "").slice(0, 2200)
    : suppliedCaption
      ? [suppliedCaption, suppliedCaption.includes(destinationUrl) ? "" : destinationCallout, hashtagSet, "#ElooGo"].filter(Boolean).join("\n\n").slice(0, 2200).trim()
      : generatedCaption;
  const publicationId = crypto.randomUUID();
  let externalId: string | null = null;
  let externalUrl: string | null = null;
  let status: "published" | "publishing" = "published";
  try {
    const token = await usableAccessToken(account as Json);
    if (parsed.data.autoSync && account.provider === "facebook") {
      // Reuse a previous Facebook post only when its exact image is unchanged.
      // A changed source image must create a fresh photo post; editing a Page post's
      // text cannot replace the already-published photo.
      const previous = (recentPublications ?? []).find((item: Json) => item.status === "published" && item.metadata?.auto_sync === true && item.metadata?.source_image_url === imageUrl && item.external_post_id);
      if (previous?.external_post_id) {
        await readJson(await fetch("https://graph.facebook.com/" + META_VERSION + "/" + previous.external_post_id, {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ message: caption, access_token: token }),
        }));
        const nextMetadata = { ...(previous.metadata ?? {}), ...metadata, source_fingerprint: sourceFingerprint, auto_sync: true, last_auto_update_at: new Date().toISOString() };
        const { error: updateError } = await db.from("tenant_social_publications").update({ caption, destination_url: destinationUrl, metadata: nextMetadata, updated_at: new Date().toISOString() }).eq("id", previous.id).eq("tenant_id", auth.tenant.id);
        if (updateError) throw new Error("social_publication_update_audit_failed");
        return json({ publication: { id: previous.id, provider: account.provider, status: "published", externalPostUrl: previous.external_post_url, destinationUrl, updated: true } }, 200);
      }
    }
    const videoMedia = /\.(mp4|mov|webm)(?:[?#]|$)/i.test(imageUrl);
    if (videoMedia) metadata = { ...metadata, media_type: "VIDEO", source_video_url: imageUrl };
    if (account.provider === "facebook") {
      if (videoMedia) {
        const result = await readJson(await fetch("https://graph.facebook.com/" + META_VERSION + "/" + account.external_account_id + "/videos", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ file_url: imageUrl, title: sourceTitle.slice(0, 90), description: caption, access_token: token }),
        }));
        externalId = String(result.id || "");
        if (!externalId) throw new Error("Facebook n’a pas confirmé la création de la publication.");
        externalUrl = "https://www.facebook.com/" + externalId;
      } else {
        // Keep a link post so the card itself remains clickable.
        const result = await readJson(await fetch("https://graph.facebook.com/" + META_VERSION + "/" + account.external_account_id + "/feed", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ message: caption, link: destinationUrl, access_token: token }),
        }));
        externalId = String(result.id || "");
        externalUrl = externalId ? "https://www.facebook.com/" + externalId : null;
      }
    } else if (account.provider === "instagram") {
      if (!imageUrl) return json({ error: "public_media_required_for_instagram" }, 422);
      if (!videoMedia && imageUrl.startsWith(APP_URL + "/api/public/media/") && !/\.jpe?g(?:[?#]|$)/i.test(imageUrl)) {
        return json({ error: "social_image_must_be_jpeg", message: "Ouvrez le contenu en modification et enregistrez-le pour préparer automatiquement sa photo en JPEG." }, 422);
      }
      const instagramApiBase = account.metadata?.auth_method === "instagram_login" ? "https://graph.instagram.com" : "https://graph.facebook.com";
      const versionPath = "/" + META_VERSION;
      const mediaParams: Record<string, string> = videoMedia
        ? { media_type: "REELS", video_url: imageUrl, caption, share_to_feed: "true", access_token: token }
        : { image_url: imageUrl, caption, access_token: token };
      const create = await readJson(await fetch(instagramApiBase + versionPath + "/" + account.external_account_id + "/media", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(mediaParams),
      }));
      const containerId = String(create.id || "").trim();
      if (!/^\d+$/.test(containerId)) throw new Error("Instagram n’a pas retourné un identifiant de média valide.");
      metadata = { ...metadata, instagram_container_id: containerId, ...(videoMedia ? { media_type: "REELS" } : {}) };
      await waitForInstagramContainer(instagramApiBase, versionPath, containerId, token);
      const published = await readJson(await fetch(instagramApiBase + versionPath + "/" + account.external_account_id + "/media_publish", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ creation_id: containerId, access_token: token }),
      }));
      externalId = String(published.id || "").trim();
      if (!/^\d+$/.test(externalId)) {
        throw new Error("Instagram n’a pas confirmé la publication : identifiant du média publié absent.");
      }
      const permalink = await fetch(instagramApiBase + versionPath + "/" + externalId + "?fields=permalink&access_token=" + encodeURIComponent(token)).then(readJson).catch(() => ({} as Json));
      externalUrl = permalink.permalink ? String(permalink.permalink) : null;
    } else if (account.provider === "tiktok") {
      if (!imageUrl) return json({ error: "public_media_required_for_tiktok" }, 422);
      const creator = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" }, body: "{}",
      }));
      const options = creator.data?.privacy_level_options ?? [];
      const privacyLevel = parsed.data.privacyLevel || "";
      if (creator.data?.creator_can_post === false) throw new Error("Ce compte TikTok ne peut pas publier pour le moment. Réessayez plus tard.");
      if (parsed.data.commercialDisclosure && !parsed.data.brandOrganicToggle && !parsed.data.brandContentToggle) throw new Error("Sélectionnez votre marque ou un partenariat de marque.");
      if (parsed.data.brandContentToggle && ["SELF_ONLY", "FOLLOWER_OF_CREATOR"].includes(privacyLevel)) throw new Error("Le contenu de marque doit être publié en visibilité publique ou entre amis.");
      if (parsed.data.allowComment && creator.data?.comment_disabled) throw new Error("TikTok a désactivé les commentaires pour ce compte.");
      if (parsed.data.allowDuet && creator.data?.duet_disabled) throw new Error("TikTok a désactivé les Duos pour ce compte.");
      if (parsed.data.allowStitch && creator.data?.stitch_disabled) throw new Error("TikTok a désactivé Stitch pour ce compte.");
      if (!privacyLevel || !options.includes(privacyLevel)) return json({ error: "tiktok_privacy_level_not_allowed", allowedPrivacyLevels: options }, 422);
      if (videoMedia) {
        // ElooGo-hosted media must use PULL_FROM_URL under TikTok's integration guidelines.
        // The eloogo.app domain/prefix must be verified in the TikTok developer portal.
        const result = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
          method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" },
          body: JSON.stringify({
            post_info: { title: (caption || sourceTitle).slice(0, 90), privacy_level: privacyLevel, disable_comment: parsed.data.allowComment !== true, disable_duet: parsed.data.allowDuet !== true, disable_stitch: parsed.data.allowStitch !== true, brand_content_toggle: parsed.data.brandContentToggle === true, brand_organic_toggle: parsed.data.brandOrganicToggle === true },
            source_info: { source: "PULL_FROM_URL", video_url: imageUrl },
          }),
        }));
        externalId = String(result.data?.publish_id || "");
        if (!externalId) throw new Error("tiktok_video_publish_initialization_failed");
      } else {
        const result = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
          method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" },
          body: JSON.stringify({
            post_info: { title: (caption || sourceTitle).slice(0, 90), description: caption.slice(0, 4000), privacy_level: privacyLevel, disable_comment: parsed.data.allowComment !== true, auto_add_music: false, brand_content_toggle: parsed.data.brandContentToggle === true, brand_organic_toggle: parsed.data.brandOrganicToggle === true },
            source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: [imageUrl] },
            post_mode: "DIRECT_POST", media_type: "PHOTO",
          }),
        }));
        externalId = String(result.data?.publish_id || "");
        if (!externalId) throw new Error("tiktok_photo_publish_initialization_failed");
      }
      status = "publishing";
    } else {
      return json({ error: "unsupported_provider" }, 400);
    }
    let savedPublicationId = publicationId;
    let pendingTikTok: { id: string } | null = null;
    if (account.provider === "tiktok") {
      let pendingQuery = db.from("tenant_social_publications").select("id")
        .eq("tenant_id", auth.tenant.id).eq("social_account_id", account.id)
        .eq("source_type", sourceType).eq("status", "draft").eq("error_code", "manual_consent_required").limit(1);
      const pendingResult = sourceId ? await pendingQuery.eq("source_id", sourceId).maybeSingle() : await pendingQuery.is("source_id", null).maybeSingle();
      pendingTikTok = pendingResult.data as { id: string } | null;
    }
    const publicationValues = {
      caption, destination_url: destinationUrl, external_post_id: externalId, external_post_url: externalUrl,
      status, published_at: status === "published" ? new Date().toISOString() : null,
      error_code: null, metadata, updated_at: new Date().toISOString(),
    };
    if (pendingTikTok) {
      const { error: saveError } = await db.from("tenant_social_publications").update(publicationValues)
        .eq("id", pendingTikTok.id).eq("tenant_id", auth.tenant.id);
      if (saveError) return json({ error: "publication_audit_failed" }, 500);
      savedPublicationId = pendingTikTok.id;
    } else {
      const { error: saveError } = await db.from("tenant_social_publications").insert({
        id: publicationId, tenant_id: auth.tenant.id, social_account_id: account.id, provider: account.provider,
        source_type: sourceType, source_id: sourceId, ...publicationValues,
        created_by: auth.user.id, idempotency_key: publicationId,
      });
      if (saveError) return json({ error: "publication_audit_failed" }, 500);
    }
    return json({ publication: { id: savedPublicationId, provider: account.provider, status, externalPostUrl: externalUrl, destinationUrl } }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "provider_publish_failed";
    await db.from("tenant_social_publications").insert({
      id: publicationId, tenant_id: auth.tenant.id, social_account_id: account.id, provider: account.provider,
      source_type: sourceType, source_id: sourceId, caption, destination_url: destinationUrl,
      status: "failed", error_code: message.slice(0, 120), created_by: auth.user.id,
      idempotency_key: publicationId, metadata,
    });
    return json({ error: "publication_failed", message: message.slice(0, 240) }, 502);
  }
}

async function publishVideo(request: Request, form: FormData) {
  const tenantId = String(form.get("tenantId") || "");
  const accountId = String(form.get("accountId") || "");
  const sourceType = String(form.get("sourceType") || "site");
  const sourceId = String(form.get("sourceId") || "");
  const caption = String(form.get("caption") || "").trim().slice(0, 2200);
  const privacyLevel = String(form.get("privacyLevel") || "");
  const consent = String(form.get("consent") || "") === "true";
  const allowComment = String(form.get("allowComment") || "") === "true";
  const allowDuet = String(form.get("allowDuet") || "") === "true";
  const allowStitch = String(form.get("allowStitch") || "") === "true";
  const commercialDisclosure = String(form.get("commercialDisclosure") || "") === "true";
  const brandOrganicToggle = String(form.get("brandOrganicToggle") || "") === "true";
  const brandContentToggle = String(form.get("brandContentToggle") || "") === "true";
  const file = form.get("video");
  if (!z.string().uuid().safeParse(tenantId).success || !z.string().uuid().safeParse(accountId).success || !(file instanceof File)
    || !z.enum(["product", "menu_item", "room", "service", "site"]).safeParse(sourceType).success
    || (sourceType !== "site" && !z.string().uuid().safeParse(sourceId).success)) {
    return json({ error: "invalid_video_request" }, 400);
  }
  const allowedTypes = new Set(["video/mp4", "video/quicktime", "video/webm"]);
  if (!allowedTypes.has(file.type) || file.size < 1 || file.size > 64 * 1024 * 1024) {
    return json({ error: "invalid_video_file", message: "Choisissez une vidéo MP4, MOV ou WebM de 64 Mo maximum." }, 422);
  }
  const auth = await authorizeTenant(request, tenantId);
  if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
  const { data: account, error: accountError } = await db.from("tenant_social_accounts")
    .select("*").eq("id", accountId).eq("tenant_id", tenantId).eq("provider", "tiktok").eq("status", "active").maybeSingle();
  if (accountError || !account) return json({ error: "tiktok_account_not_found" }, 404);
  if (!consent) return json({ error: "tiktok_explicit_consent_required", message: "Confirmez votre accord avant d’envoyer cette vidéo à TikTok." }, 422);
  const publicationId = crypto.randomUUID();
  let destinationUrl = APP_URL + "/s/" + encodeURIComponent(auth.tenant.slug);
  if (sourceType === "product") destinationUrl += "?product=" + encodeURIComponent(sourceId);
  if (["room", "service"].includes(sourceType)) destinationUrl += "?recordKind=" + encodeURIComponent(sourceType) + "&recordId=" + encodeURIComponent(sourceId);
  if (sourceType === "menu_item") destinationUrl += "?menuItem=" + encodeURIComponent(sourceId);
  const metadata: Json = { media_type: "VIDEO", file_name: file.name.slice(0, 180), file_size: file.size, video_mime_type: file.type, source_type: sourceType };
  try {
    const token = await usableAccessToken(account as Json);
    const creator = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" },
      body: "{}",
    }));
    const options = creator.data?.privacy_level_options ?? [];
    if (creator.data?.creator_can_post === false) throw new Error("Ce compte TikTok ne peut pas publier pour le moment. Réessayez plus tard.");
    if (commercialDisclosure && !brandOrganicToggle && !brandContentToggle) throw new Error("Sélectionnez votre marque ou un partenariat de marque.");
    if (brandContentToggle && ["SELF_ONLY", "FOLLOWER_OF_CREATOR"].includes(privacyLevel)) throw new Error("Le contenu de marque doit être publié en visibilité publique ou entre amis.");
    if (allowComment && creator.data?.comment_disabled) throw new Error("TikTok a désactivé les commentaires pour ce compte.");
    if (allowDuet && creator.data?.duet_disabled) throw new Error("TikTok a désactivé les Duos pour ce compte.");
    if (allowStitch && creator.data?.stitch_disabled) throw new Error("TikTok a désactivé Stitch pour ce compte.");
    if (!privacyLevel || !options.includes(privacyLevel)) {
      return json({ error: "tiktok_privacy_level_not_allowed", allowedPrivacyLevels: options }, 422);
    }
    const init = await readJson(await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        post_info: {
          title: caption || file.name.replace(/\\.[^.]+$/, "").slice(0, 90),
          privacy_level: privacyLevel,
          disable_comment: !allowComment,
          disable_duet: !allowDuet,
          disable_stitch: !allowStitch,
          brand_content_toggle: brandContentToggle,
          brand_organic_toggle: brandOrganicToggle,
        },
        source_info: { source: "FILE_UPLOAD", video_size: file.size, chunk_size: file.size, total_chunk_count: 1 },
      }),
    }));
    const publishId = String(init.data?.publish_id || "");
    const uploadUrl = String(init.data?.upload_url || "");
    if (!publishId || !uploadUrl) throw new Error("tiktok_video_upload_initialization_failed");
    // Stream the File directly to TikTok. Do not materialize a second ArrayBuffer:
    // on mobile devices this doubled the peak memory footprint for large videos and
    // could terminate the Worker/browser request before TikTok received the file.
    const upload = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type,
        "Content-Range": "bytes 0-" + (file.size - 1) + "/" + file.size,
      },
      body: file,
    });
    if (!upload.ok) {
      const details = await upload.text().catch(() => "");
      throw new Error("tiktok_video_upload_failed_" + upload.status + (details ? "_" + details.slice(0, 100) : ""));
    }
    let savedPublicationId = publicationId;
    let pendingQuery = db.from("tenant_social_publications").select("id")
      .eq("tenant_id", auth.tenant.id).eq("social_account_id", account.id)
      .eq("source_type", sourceType).eq("status", "draft").eq("error_code", "manual_consent_required").limit(1);
    const pendingResult = sourceId ? await pendingQuery.eq("source_id", sourceId).maybeSingle() : await pendingQuery.is("source_id", null).maybeSingle();
    const pending = pendingResult.data as { id: string } | null;
    const publicationValues = {
      caption, destination_url: destinationUrl, external_post_id: publishId, external_post_url: null,
      status: "publishing", published_at: null, error_code: null, metadata, updated_at: new Date().toISOString(),
    };
    if (pending) {
      const { error: saveError } = await db.from("tenant_social_publications").update(publicationValues)
        .eq("id", pending.id).eq("tenant_id", auth.tenant.id);
      if (saveError) throw new Error("publication_audit_failed");
      savedPublicationId = pending.id;
    } else {
      const { error: saveError } = await db.from("tenant_social_publications").insert({
        id: publicationId, tenant_id: auth.tenant.id, social_account_id: account.id, provider: "tiktok",
        source_type: sourceType, source_id: sourceId || null, ...publicationValues,
        created_by: auth.user.id, idempotency_key: publicationId,
      });
      if (saveError) throw new Error("publication_audit_failed");
    }
    return json({ publication: { id: savedPublicationId, provider: "tiktok", status: "publishing", destinationUrl } }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "tiktok_video_publish_failed";
    await db.from("tenant_social_publications").insert({
      id: publicationId, tenant_id: auth.tenant.id, social_account_id: account.id, provider: "tiktok",
      source_type: "site", source_id: null, caption, destination_url: destinationUrl,
      status: "failed", error_code: message.slice(0, 120), created_by: auth.user.id,
      idempotency_key: publicationId, metadata,
    });
    return json({ error: "video_publication_failed", message: message.slice(0, 240) }, 502);
  }
}

function xmlEscape(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&apos;");
}
export async function catalogFeed(request: Request) {
  const url = new URL(request.url);
  const tenantId = url.searchParams.get("tenantId") || "";
  const token = url.searchParams.get("token") || "";
  if (!z.string().uuid().safeParse(tenantId).success || token.length < 32) return new Response("Not found", { status: 404 });
  const { data: feed } = await db.from("tenant_social_catalog_feeds").select("token_hash").eq("tenant_id", tenantId).maybeSingle();
  if (!feed || feed.token_hash !== await sha(token)) return new Response("Not found", { status: 404 });
  const { data: tenant } = await db.from("tenants").select("id,slug,name,sector,currency,locale,status").eq("id", tenantId).maybeSingle();
  if (!tenant || tenant.status !== "active") return new Response("Not found", { status: 404 });
  const rows: Json[] = [];
  if (["commerce", "fashion", "restaurant"].includes(tenant.sector)) {
    const { data } = await db.from("records").select("id,title,amount,status,data").eq("tenant_id", tenantId).eq("kind", "product").eq("is_public", true).order("created_at", { ascending: false }).limit(5000);
    for (const item of data ?? []) {
      const d = (item.data && typeof item.data === "object" ? item.data : {}) as Json;
      const image = mediaUrl(d.image || d.image_url, tenantId); if (!image) continue;
      rows.push({ id: item.id, title: item.title, description: d.description || item.title, price: item.amount ?? d.price ?? 0, image, link: APP_URL + "/s/" + encodeURIComponent(tenant.slug) + "/produit/" + encodeURIComponent(item.id), availability: ["archived", "inactive", "unavailable"].includes(String(item.status || "").toLowerCase()) ? "out of stock" : "in stock" });
    }
  }
  if (tenant.sector === "restaurant") {
    const { data } = await db.from("menu_items").select("id,name,description,price,image_url,available").eq("tenant_id", tenantId).eq("available", true).order("sort").limit(5000);
    for (const item of data ?? []) {
      const image = mediaUrl(item.image_url, tenantId); if (!image) continue;
      rows.push({ id: item.id, title: item.name, description: item.description || item.name, price: item.price || 0, image, link: APP_URL + "/s/" + encodeURIComponent(tenant.slug) + "/menu/" + encodeURIComponent(item.id), availability: "in stock" });
    }
  }
  const currency = String(tenant.currency || "XOF").toUpperCase();
  const money = (value: unknown) => { const amount = Number(value); return (Number.isFinite(amount) ? amount : 0).toFixed(["XOF", "XAF"].includes(currency) ? 0 : 2) + " " + currency; };
  const items = rows.map((item) => "<item><g:id>" + xmlEscape(item.id) + "</g:id><g:title>" + xmlEscape(item.title) + "</g:title><g:description>" + xmlEscape(item.description) + "</g:description><g:availability>" + item.availability + "</g:availability><g:condition>new</g:condition><g:price>" + xmlEscape(money(item.price)) + "</g:price><g:link>" + xmlEscape(item.link) + "</g:link><g:image_link>" + xmlEscape(item.image) + "</g:image_link><g:brand>" + xmlEscape(tenant.name) + "</g:brand></item>").join("");
  const body = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${xmlEscape(tenant.name)} — Catalogue ElooGo</title><link>${APP_URL}/s/${encodeURIComponent(tenant.slug)}</link><description>Catalogue produits synchronisé depuis ElooGo</description>${items}</channel></rss>`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
async function handler(request: Request) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname.endsWith("/catalog")) return catalogFeed(request);
  if (request.method === "GET" && url.searchParams.has("state") && (url.searchParams.has("code") || url.searchParams.has("error"))) return callback(request);
  if (request.method === "GET") {
    const tenantId = url.searchParams.get("tenantId") || "";
    if (!z.string().uuid().safeParse(tenantId).success) return json({ error: "tenant_id_required" }, 400);
    return listAccounts(request, tenantId);
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if ((request.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    if (!form) return json({ error: "invalid_multipart_form" }, 400);
    if (form.get("action") === "publish_video") return publishVideo(request, form);
  }
  let body: Json;
  try { body = await request.json() as Json; } catch { return json({ error: "invalid_json" }, 400); }
  if (body.action === "start") {
    const parsed = z.object({ action: z.literal("start"), tenantId: z.string().uuid(), provider: z.enum(["facebook", "instagram", "tiktok"]), environment: z.enum(["production", "sandbox"]).optional() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const auth = await authorizeTenant(request, parsed.data.tenantId);
    if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
    const sandbox = parsed.data.provider === "tiktok" && parsed.data.environment === "sandbox";
    const state = hex(crypto.getRandomValues(new Uint8Array(32))) + (sandbox ? ".sandbox" : "");
    const { error } = await db.from("tenant_social_oauth_states").insert({
      state_hash: await sha(state), tenant_id: auth.tenant.id, user_id: auth.user.id,
      provider: parsed.data.provider, expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    if (error) return json({ error: "oauth_state_unavailable" }, 500);
    let target: URL;
    if (parsed.data.provider === "instagram") {
      const appId = process.env.META_SOCIAL_APP_ID;
      if (!appId || !META_INSTAGRAM_UNIFIED_CONFIG_ID) return json({ error: "meta_instagram_unified_configuration_missing" }, 503);
      target = new URL("https://www.facebook.com/" + META_VERSION + "/dialog/oauth");
      target.search = new URLSearchParams({
        client_id: appId, redirect_uri: CALLBACK_URL, state, response_type: "code",
        config_id: META_INSTAGRAM_UNIFIED_CONFIG_ID,
        override_default_response_type: "true",
      }).toString();    } else if (parsed.data.provider === "facebook") {
      const appId = process.env.META_SOCIAL_APP_ID;
      if (!appId) return json({ error: "meta_credentials_missing" }, 503);
      target = new URL("https://www.facebook.com/" + META_VERSION + "/dialog/oauth");
      const oauthParams = new URLSearchParams({ client_id: appId, redirect_uri: CALLBACK_URL, state, response_type: "code" });
      if (META_SOCIAL_LOGIN_CONFIG_ID) oauthParams.set("config_id", META_SOCIAL_LOGIN_CONFIG_ID);
      else oauthParams.set("scope", META_SCOPES.join(","));
      target.search = oauthParams.toString();
    } else {
      const sandbox = parsed.data.environment === "sandbox";
      const clientKey = sandbox ? process.env.TIKTOK_SANDBOX_CLIENT_KEY : process.env.TIKTOK_CLIENT_KEY;
      if (!clientKey) return json({ error: sandbox ? "tiktok_sandbox_credentials_missing" : "tiktok_credentials_missing" }, 503);
      target = new URL("https://www.tiktok.com/v2/auth/authorize/");
      target.search = new URLSearchParams({ client_key: clientKey, redirect_uri: CALLBACK_URL, state, response_type: "code", scope: TIKTOK_SCOPES.join(",") }).toString();
    }
    return json({ authorizationUrl: target.toString() });
  }
  if (body.action === "disconnect") {
    const parsed = z.object({ action: z.literal("disconnect"), tenantId: z.string().uuid(), accountId: z.string().uuid() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const auth = await authorizeTenant(request, parsed.data.tenantId);
    if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
    const { data, error } = await db.from("tenant_social_accounts").delete()
      .eq("id", parsed.data.accountId).eq("tenant_id", auth.tenant.id).select("id").maybeSingle();
    if (error || !data) return json({ error: "social_account_not_found" }, 404);
    return json({ disconnected: true });
  }
  if (body.action === "create_catalog_feed") {
    const parsed = z.object({ action: z.literal("create_catalog_feed"), tenantId: z.string().uuid() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const auth = await authorizeTenant(request, parsed.data.tenantId);
    if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const { error } = await db.from("tenant_social_catalog_feeds").upsert({ tenant_id: auth.tenant.id, token_hash: await sha(token), created_by: auth.user.id, updated_at: new Date().toISOString() }, { onConflict: "tenant_id" });
    if (error) return json({ error: "catalog_feed_create_failed" }, 500);
    return json({ feedUrl: APP_URL + "/api/social/catalog?tenantId=" + encodeURIComponent(auth.tenant.id) + "&token=" + encodeURIComponent(token) });
  }
  if (body.action === "select_meta_accounts") {
    const parsed = z.object({ action: z.literal("select_meta_accounts"), tenantId: z.string().uuid(), candidateIds: z.array(z.string().uuid()).min(1).max(100) }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const auth = await authorizeTenant(request, parsed.data.tenantId);
    if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
    const { data: candidates, error } = await db.from("tenant_social_oauth_candidates").select("*")
      .eq("tenant_id", auth.tenant.id).in("id", parsed.data.candidateIds).gt("expires_at", new Date().toISOString());
    if (error) return json({ error: "social_candidates_unavailable" }, 500);
    if (!candidates?.length || candidates.length !== parsed.data.candidateIds.length) return json({ error: "social_selection_expired" }, 422);
    for (const candidate of candidates as Json[]) {
      await saveAccount({
        tenantId: auth.tenant.id, provider: candidate.provider, accountType: candidate.account_type,
        externalId: candidate.external_account_id, name: candidate.account_name, username: candidate.username,
        accessToken: await decryptToken(candidate.access_token_ciphertext), scopes: candidate.scopes ?? META_SCOPES,
        connectedBy: auth.user.id, metadata: { ...(candidate.metadata ?? {}), publish_enabled: false },
      });
    }
    const { error: deleteError } = await db.from("tenant_social_oauth_candidates").delete().eq("tenant_id", auth.tenant.id).in("id", parsed.data.candidateIds);
    if (deleteError) return json({ error: "social_selection_cleanup_failed" }, 500);
    return json({ selected: candidates.length });
  }
  if (body.action === "configure") {
    const parsed = z.object({ action: z.literal("configure"), tenantId: z.string().uuid(), accountId: z.string().uuid(), publishEnabled: z.boolean(), publishSources: z.array(z.enum(["product", "menu_item", "room", "service"])).max(4).optional() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const auth = await authorizeTenant(request, parsed.data.tenantId);
    if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
    const { data: account, error } = await db.from("tenant_social_accounts").select("id,metadata,account_type").eq("id", parsed.data.accountId).eq("tenant_id", auth.tenant.id).maybeSingle();
    if (error || !account) return json({ error: "social_account_not_found" }, 404);
    if (account.account_type === "facebook_profile" && parsed.data.publishEnabled) return json({ error: "facebook_personal_profile_read_only" }, 403);
    const metadata = { ...(account.metadata ?? {}), publish_enabled: parsed.data.publishEnabled, ...(parsed.data.publishSources ? { publish_sources: parsed.data.publishSources } : {}) };
    const { error: updateError } = await db.from("tenant_social_accounts").update({ metadata, updated_at: new Date().toISOString() }).eq("id", account.id).eq("tenant_id", auth.tenant.id);
    if (updateError) return json({ error: "social_account_update_failed" }, 500);
    return json({ accountId: account.id, publish_enabled: parsed.data.publishEnabled });
  }
  if (body.action === "sync") {
    const parsed = z.object({ action: z.literal("sync"), tenantId: z.string().uuid(), sourceType: z.enum(["product", "menu_item", "room", "service"]), sourceId: z.string().uuid() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const auth = await authorizeTenant(request, parsed.data.tenantId);
    if (!auth) return json({ error: "unauthorized_or_forbidden" }, 403);
    const { data: destinations, error } = await db.from("tenant_social_accounts").select("id,provider,metadata").eq("tenant_id", auth.tenant.id).eq("status", "active").in("provider", ["facebook", "instagram", "tiktok"]).neq("account_type", "facebook_profile");
    if (error) return json({ error: "social_destinations_unavailable" }, 500);
    const allDestinations = destinations ?? [];
    const selected = allDestinations.filter((account: Json) => account.provider !== "tiktok" && account.metadata?.publish_enabled !== false && (!Array.isArray(account.metadata?.publish_sources) || account.metadata.publish_sources.includes(parsed.data.sourceType)));
    const manualTikTok = allDestinations.filter((account: Json) => account.provider === "tiktok");
    if (!selected.length && !manualTikTok.length) return json({ synced: 0, skipped: true, reason: "no_enabled_destinations" });
    const results: Json[] = [];
    for (const account of manualTikTok) {
      const { data: pending } = await db.from("tenant_social_publications")
        .select("id").eq("tenant_id", auth.tenant.id).eq("social_account_id", account.id)
        .eq("source_type", parsed.data.sourceType).eq("source_id", parsed.data.sourceId)
        .eq("status", "draft").eq("error_code", "manual_consent_required").limit(1).maybeSingle();
      if (!pending) {
        const { error: auditError } = await db.from("tenant_social_publications").insert({
          id: crypto.randomUUID(), tenant_id: auth.tenant.id, social_account_id: account.id,
          provider: "tiktok", source_type: parsed.data.sourceType, source_id: parsed.data.sourceId,
          caption: "Publication en attente de votre confirmation TikTok",
          destination_url: APP_URL + "/s/" + encodeURIComponent(auth.tenant.slug),
          status: "draft", error_code: "manual_consent_required", created_by: auth.user.id,
          idempotency_key: crypto.randomUUID(),
          metadata: { manual_consent_required: true, source_type: parsed.data.sourceType },
        });
        if (auditError) console.error("[social pending TikTok audit]", auditError);
      }
      results.push({
        accountId: account.id, provider: "tiktok", ok: false, skipped: true, error: "manual_consent_required",
        message: "TikTok requiert une confirmation manuelle. La publication n’a pas été envoyée.",
      });
    }
    for (const account of selected) {
      const payload = { tenantId: auth.tenant.id, accountId: account.id, sourceType: parsed.data.sourceType, ...(parsed.data.sourceType === "menu_item" ? { menuItemId: parsed.data.sourceId } : parsed.data.sourceType === "product" ? { productId: parsed.data.sourceId } : { recordId: parsed.data.sourceId }), autoSync: true };
      const response = await publish(new Request(request.url, { method: "POST", headers: { Authorization: request.headers.get("Authorization") || "", "Content-Type": "application/json" }, body: JSON.stringify(payload) }), payload);
      const result = await response.json().catch(() => ({})) as Json;
      results.push({
        accountId: account.id,
        provider: account.provider,
        ok: response.ok,
        ...(result.publication ? { status: result.publication.status } : {
          error: String(result.error || "publication_failed"),
          ...(result.message ? { message: String(result.message) } : {}),
        }),
      });
    }
    return json({ synced: results.filter((item) => item.ok && item.status !== "already_synced").length, results });
  }
  if (body.action === "publish") return publish(request, body);
  return json({ error: "unknown_action" }, 400);
}
export const Route = createFileRoute("/api/social")({ server: { handlers: {
  GET: async ({ request }) => handler(request),
  POST: async ({ request }) => handler(request),
} } });