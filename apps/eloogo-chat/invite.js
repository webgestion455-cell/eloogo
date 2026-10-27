import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
$("year").textContent = String(new Date().getFullYear());
const token = new URLSearchParams(location.search).get("token") || "";
const alertBox = $("invite-alert");
const show = (message, kind = "info") => { alertBox.textContent = message; alertBox.className = "saas-alert " + kind; };
async function hashToken(value) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(hash)].map((v) => v.toString(16).padStart(2, "0")).join("");
}
async function boot() {
  if (!/^[a-f0-9]{64}$/i.test(token)) { show("Ce lien d'invitation est invalide.", "error"); return; }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) { show("Connectez-vous avec l'adresse e-mail qui a reçu cette invitation, puis revenez sur ce lien.", "info"); $("invite-login").href = "/auth.html?mode=login&next=" + encodeURIComponent(location.pathname + location.search); return; }
  show("Invitation prête pour " + (user.email || "votre compte") + ". Confirmez pour rejoindre l'équipe.", "success");
  $("accept-invite").disabled = false;
}
$("accept-invite").addEventListener("click", async () => {
  $("accept-invite").disabled = true; show("Acceptation de l'invitation…");
  try {
    const tokenHash = await hashToken(token);
    const { data, error } = await supabase.functions.invoke("accept-chat-invitation", { body: { tokenHash } });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    show("Invitation acceptée. Vous pouvez maintenant ouvrir votre espace.", "success");
    setTimeout(() => location.assign("/workspace.html"), 1000);
  } catch (error) { show(error.message || "Impossible d'accepter cette invitation.", "error"); $("accept-invite").disabled = false; }
});
boot();