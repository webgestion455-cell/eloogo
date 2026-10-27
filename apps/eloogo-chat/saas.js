import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
const $ = (id) => document.getElementById(id);
const showAlert = (id, message, kind = "info") => {
  const el = $(id); if (!el) return;
  el.textContent = message; el.className = "saas-alert " + kind; el.hidden = false;
};
const hideAlert = (id) => { const el = $(id); if (el) el.hidden = true; };
const normalizeSlug = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const sha256 = async (value) => {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
const safeText = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

if ($("year")) $("year").textContent = String(new Date().getFullYear());
const getNextPath = () => {
  const candidate = new URLSearchParams(location.search).get("next") || "/workspace.html";
  return candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : "/workspace.html";
};

if ($("signup-form") && $("login-form")) {
  const tabs = [...document.querySelectorAll(".auth-tab")];
  const setMode = (mode) => {
    $("signup-form").hidden = mode !== "signup";
    $("login-form").hidden = mode !== "login";
    $("reset-form").hidden = mode !== "reset";
    document.querySelector(".auth-tabs").hidden = mode === "reset";
    tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.mode === mode));
    hideAlert("auth-alert");
    const next = new URLSearchParams(location.search).get("next");
    const nextParam = next && next.startsWith("/") && !next.startsWith("//") ? "&next=" + encodeURIComponent(next) : "";
    history.replaceState(null, "", (mode === "login" ? "/auth.html?mode=login" : mode === "reset" ? "/auth.html?mode=reset" : "/auth.html?mode=signup") + nextParam + (mode === "reset" ? location.hash : ""));
  };
  tabs.forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.mode)));
  const initialMode = location.hash.includes("type=recovery") || new URLSearchParams(location.search).get("mode") === "reset" ? "reset" : new URLSearchParams(location.search).get("mode") === "login" ? "login" : "signup";
  setMode(initialMode);
  $("signup-form").addEventListener("submit", async (event) => {
    event.preventDefault(); hideAlert("auth-alert");
    const button = event.submitter; if (button) { button.disabled = true; button.textContent = "Création du compte…"; }
    const name = $("signup-name").value.trim();
    const email = $("signup-email").value.trim().toLowerCase();
    const password = $("signup-password").value;
    try {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { full_name: name }, emailRedirectTo: location.origin + getNextPath() },
      });
      if (error) throw error;
      if (data.session) location.assign(getNextPath());
      else showAlert("auth-alert", "Compte créé. Consultez votre boîte e-mail pour confirmer votre adresse, puis connectez-vous. Pensez aussi à vérifier les courriers indésirables.", "success");
      $("signup-form").reset();
    } catch (error) { showAlert("auth-alert", error.message || "Impossible de créer le compte pour le moment.", "error"); }
    finally { if (button) { button.disabled = false; button.innerHTML = 'Créer mon compte <span>→</span>'; } }
  });
  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault(); hideAlert("auth-alert");
    const button = event.submitter; if (button) { button.disabled = true; button.textContent = "Connexion…"; }
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: $("login-email").value.trim().toLowerCase(), password: $("login-password").value });
      if (error) throw error;
      location.assign(getNextPath());
    } catch (error) { showAlert("auth-alert", error.message || "Connexion impossible. Vérifiez vos identifiants.", "error"); }
    finally { if (button) { button.disabled = false; button.innerHTML = "Se connecter <span>→</span>"; } }
  });
  $("reset-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = $("reset-password").value;
    if (password !== $("reset-password-confirm").value) { showAlert("auth-alert", "Les deux mots de passe ne correspondent pas.", "error"); return; }
    const button = event.submitter; if (button) { button.disabled = true; button.textContent = "Mise à jour…"; }
    try { const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; showAlert("auth-alert", "Mot de passe mis à jour. Votre compte ElooGo Chat est prêt.", "success"); setTimeout(() => location.assign("/workspace.html"), 700); }
    catch (error) { showAlert("auth-alert", error.message || "Impossible de modifier le mot de passe.", "error"); }
    finally { if (button) { button.disabled = false; button.textContent = "Mettre à jour le mot de passe"; } }
  });
  $("forgot-password").addEventListener("click", async () => {
    const email = $("login-email").value.trim().toLowerCase();
    if (!email) { showAlert("auth-alert", "Saisissez votre adresse e-mail avant de demander la réinitialisation.", "error"); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/auth.html?mode=reset" });
    showAlert("auth-alert", error ? error.message : "Si un compte correspond à cette adresse, un e-mail de réinitialisation va être envoyé.", error ? "error" : "success");
  });
}

if ($("workspace-wrap") || $("create-org-panel") || $("org-list-panel")) {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) location.replace("/auth.html?mode=login");
  else {
    const user = authData.user;
    if ($("signed-in-email")) $("signed-in-email").textContent = user.email || "";
    if ($("greeting-name")) $("greeting-name").textContent = (user.user_metadata?.full_name || user.email?.split("@")[0] || "bienvenue").split(" ")[0];
    $("logout-button")?.addEventListener("click", async () => { await supabase.auth.signOut(); location.assign("/auth.html?mode=login"); });
    let organizations = [];
    let activeOrganization = null;
    const roleLabels = { owner: "Propriétaire", admin: "Administrateur", supervisor: "Superviseur", agent: "Agent", viewer: "Lecture seule" };
    const loadOrganizations = async () => {
      hideAlert("workspace-alert");
      const { data, error } = await supabase.from("organizations").select("id,name,slug,status,created_at").order("created_at", { ascending: false });
      if (error) { showAlert("workspace-alert", "Impossible de charger vos espaces : " + error.message, "error"); return; }
      organizations = data || [];
      $("create-org-panel").hidden = organizations.length > 0;
      $("org-list-panel").hidden = organizations.length === 0;
      $("org-detail-panel").hidden = true;
      $("org-list").innerHTML = organizations.map((org) => '<article class="org-card" role="button" tabindex="0" data-org="' + safeText(org.id) + '"><h3>' + safeText(org.name) + '</h3><p>chat.eloogo.app/c/' + safeText(org.slug) + '</p><div class="org-card-footer"><span>' + safeText(org.status === "active" ? "Actif" : org.status) + '</span><span class="role-pill">Ouvrir l’espace →</span></div></article>').join("");
      $("org-list").querySelectorAll("[data-org]").forEach((card) => {
        const open = () => openOrganization(card.dataset.org);
        card.addEventListener("click", open);
        card.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } });
      });
    };
    const openOrganization = async (id) => {
      const org = organizations.find((item) => item.id === id); if (!org) return;
      activeOrganization = org;
      $("open-inbox-button").href = "/inbox.html?org=" + encodeURIComponent(org.id);
      $("org-list-panel").hidden = true; $("create-org-panel").hidden = true; $("org-detail-panel").hidden = false;
      $("detail-org-name").textContent = org.name; $("detail-org-meta").textContent = "Identifiant : " + org.id + " · Lien demandé : chat.eloogo.app/c/" + org.slug;
      hideAlert("workspace-alert");
      const { data: settings, error } = await supabase.from("organization_settings").select("*").eq("organization_id", id).maybeSingle();
      if (error) { showAlert("workspace-alert", "Paramètres indisponibles : " + error.message, "error"); return; }
      $("brand-name").value = settings?.brand_name || org.name;
      $("brand-color").value = settings?.brand_primary_color || "#2563eb";
      $("brand-logo-file").value = "";
      $("brand-logo-file").dataset.currentPath = settings?.brand_logo_path || "";
      const logoPreview = $("brand-logo-preview");
      logoPreview.replaceChildren();
      logoPreview.hidden = true;
      if (settings?.brand_logo_path) {
        const { data: signedLogo } = await supabase.storage.from("eloogo-chat-assets").createSignedUrl(settings.brand_logo_path, 1800);
        if (signedLogo?.signedUrl) {
          const image = document.createElement("img"); image.src = signedLogo.signedUrl; image.alt = "Logo actuel";
          const label = document.createElement("span"); label.textContent = "Logo actuellement enregistré";
          logoPreview.append(image, label); logoPreview.hidden = false;
        }
      }
      $("public-chat-enabled").checked = Boolean(settings?.public_chat_enabled);
      $("public-chat-link").value = location.origin + "/c/" + org.slug;
      const { data: subscription } = await supabase.from("organization_subscriptions").select("status,plan_id,plans(name,code,max_agents,max_conversations_month)").eq("organization_id", id).maybeSingle();
      if (subscription?.plans) {
        $("plan-name").textContent = subscription.plans.name;
        $("plan-details").textContent = "Jusqu’à " + subscription.plans.max_agents + " agents · " + subscription.plans.max_conversations_month.toLocaleString("fr-FR") + " conversations/mois";
      }
      $("invite-result").hidden = true;
      $("invite-form").dataset.orgId = id;
    };
    $("create-org-form").addEventListener("submit", async (event) => {
      event.preventDefault(); hideAlert("workspace-alert");
      const button = event.submitter; if (button) { button.disabled = true; button.textContent = "Création…"; }
      const name = $("org-name").value.trim();
      const slug = normalizeSlug($("org-slug").value || name);
      if (slug.length < 3 || slug.length > 60) { showAlert("workspace-alert", "Le lien doit contenir au moins 3 caractères.", "error"); if (button) button.disabled = false; return; }
      try {
        const { error } = await supabase.from("organizations").insert({ name, slug, owner_id: user.id });
        if (error) throw error;
        $("create-org-form").reset();
        showAlert("workspace-alert", "Votre espace entreprise a été créé.", "success");
        await loadOrganizations();
      } catch (error) { showAlert("workspace-alert", error.message || "Impossible de créer l’espace.", "error"); }
      finally { if (button) { button.disabled = false; button.innerHTML = 'Créer mon espace <span>→</span>'; } }
    });
    $("org-name").addEventListener("input", () => { if (!$("org-slug").dataset.edited) $("org-slug").value = normalizeSlug($("org-name").value); });
    $("org-slug").addEventListener("input", () => { $("org-slug").dataset.edited = "1"; $("org-slug").value = normalizeSlug($("org-slug").value); });
    $("new-org-button")?.addEventListener("click", () => { $("org-list-panel").hidden = true; $("create-org-panel").hidden = false; });
    $("back-orgs-button")?.addEventListener("click", () => { $("org-detail-panel").hidden = true; $("org-list-panel").hidden = false; });
    $("org-settings-form").addEventListener("submit", async (event) => {
      event.preventDefault(); if (!activeOrganization) return;
      hideAlert("workspace-alert");
      const button = event.submitter; if (button) { button.disabled = true; button.textContent = "Enregistrement…"; }
      try {
        let logoPath = $("brand-logo-file").dataset.currentPath || null;
        const logoFile = $("brand-logo-file").files?.[0];
        if (logoFile) {
          const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
          if (!allowedTypes.includes(logoFile.type) || logoFile.size > 2 * 1024 * 1024) throw new Error("Le logo doit être un PNG, JPG ou WebP de 2 Mo maximum.");
          const extension = logoFile.type === "image/png" ? "png" : logoFile.type === "image/webp" ? "webp" : "jpg";
          logoPath = activeOrganization.id + "/brand/" + user.id + "/logo." + extension;
          const { error: uploadError } = await supabase.storage.from("eloogo-chat-assets").upload(logoPath, logoFile, { upsert: true, contentType: logoFile.type, cacheControl: "3600" });
          if (uploadError) throw uploadError;
          $("brand-logo-file").dataset.currentPath = logoPath;
        }
        const payload = { organization_id: activeOrganization.id, brand_logo_path: logoPath, brand_name: $("brand-name").value.trim(), brand_primary_color: $("brand-color").value, public_chat_enabled: $("public-chat-enabled").checked, updated_at: new Date().toISOString() };
        const { error } = await supabase.from("organization_settings").update(payload).eq("organization_id", activeOrganization.id);
        if (error) throw error;
        showAlert("workspace-alert", "Paramètres enregistrés. Votre identité de marque et les réglages de chat sont à jour.", "success");
      } catch (error) { showAlert("workspace-alert", error.message || "Impossible d’enregistrer les paramètres.", "error"); }
      finally { if (button) { button.disabled = false; button.textContent = "Enregistrer les paramètres"; } }
    });
    $("invite-form").addEventListener("submit", async (event) => {
      event.preventDefault(); const orgId = $("invite-form").dataset.orgId; if (!orgId) return;
      hideAlert("workspace-alert");
      const email = $("invite-email").value.trim().toLowerCase();
      const role = $("invite-role").value;
      const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
      const token = [...tokenBytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const tokenHash = await sha256(token);
      const { error } = await supabase.from("organization_invitations").insert({ organization_id: orgId, email, role, token_hash: tokenHash, invited_by: user.id, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() });
      if (error) { showAlert("workspace-alert", error.message || "Impossible de créer l’invitation.", "error"); return; }
      $("invite-link").value = location.origin + "/invite.html?token=" + encodeURIComponent(token);
      $("invite-result").hidden = false;
      showAlert("workspace-alert", "Invitation prête. Partagez ce lien avec la personne invitée ; elle doit se connecter avec cette adresse e-mail.", "success");
    });
    $("copy-public-chat-link")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("public-chat-link").value); $("copy-public-chat-link").textContent = "Copié ✓"; }
      catch { $("public-chat-link").select(); document.execCommand("copy"); $("copy-public-chat-link").textContent = "Copié ✓"; }
    });
    $("copy-invite")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("invite-link").value); $("copy-invite").textContent = "Lien copié ✓"; }
      catch { $("invite-link").select(); document.execCommand("copy"); $("copy-invite").textContent = "Lien copié ✓"; }
    });
    await loadOrganizations();
  }
}
