import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";
const $ = (id) => document.getElementById(id);
const slugMatch = location.pathname.match(/^\/c\/([a-z0-9][a-z0-9-]{1,58}[a-z0-9])\/?$/i);
const slug = slugMatch?.[1]?.toLowerCase() || new URLSearchParams(location.search).get("slug") || "";
let welcomeText = "Votre conversation commence ici. Écrivez-nous, notre équipe vous répondra dès que possible.";
const API = SUPABASE_URL + "/functions/v1/public-chat";
let conversationId = null, visitorToken = "", pollTimer = null, brandColor = "#2563eb", lastMessageSignature = "";
const alertUser = (message, kind = "info") => { const el = $("customer-alert"); el.textContent = message; el.className = "saas-alert " + kind; el.hidden = false; };
const hashlessToken = () => { const bytes = crypto.getRandomValues(new Uint8Array(32)); return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(""); };
const escapeText = (value) => String(value ?? "");
async function call(action, extra = {}) {
  const response = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json", "apikey": SUPABASE_PUBLISHABLE_KEY, "Authorization": "Bearer " + SUPABASE_PUBLISHABLE_KEY }, body: JSON.stringify({ action, slug, ...extra }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Le service de chat est temporairement indisponible.");
  return data;
}
function renderMessages(messages) {
  const signature = (messages || []).map((m) => m.id + ":" + m.created_at).join("|");
  if (signature === lastMessageSignature) return;
  lastMessageSignature = signature;
  const list = $("customer-messages"); list.replaceChildren();
  if (!messages?.length) {
    const empty = document.createElement("p"); empty.className = "customer-empty"; empty.textContent = welcomeText; list.append(empty); return;
  }
  for (const item of messages) {
    const bubble = document.createElement("div"); bubble.className = "customer-message" + (item.sender_kind === "customer" ? " mine" : "");
    const body = document.createElement("div"); body.textContent = escapeText(item.body); bubble.append(body);
    const time = document.createElement("time");
    const date = new Date(item.created_at);
    if (!Number.isNaN(date.getTime())) {
      const datePart = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
      const timePart = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
      const rawZone = new Intl.DateTimeFormat("en-US", { timeZoneName: "shortOffset" }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
      const zonePart = rawZone === "GMT+0" || rawZone === "GMT-0" ? "GMT" : rawZone;
      time.textContent = `${datePart}, ${timePart} ${zonePart}`;
    }
    bubble.append(time); list.append(bubble);
  }
  list.scrollTop = list.scrollHeight;
}
async function refreshMessages() {
  if (!conversationId || !visitorToken) return;
  try {
    const data = await call("messages", { visitorToken, conversationId });
    renderMessages(data.messages);
    if (data.status === "closed" || data.status === "resolved") { $("customer-status").textContent = "Cette conversation est terminée."; $("customer-message").disabled = true; $("customer-send-button").disabled = true; }
  } catch (error) { console.warn("Chat refresh:", error.message); }
}
async function startConversation(name = "", email = "") {
  visitorToken = localStorage.getItem("eloogo-chat-visitor-" + slug) || hashlessToken();
  localStorage.setItem("eloogo-chat-visitor-" + slug, visitorToken);
  const data = await call("start", { visitorToken, name, email });
  conversationId = data.conversationId;
  $("visitor-form").hidden = true; $("conversation-panel").hidden = false;
  $("customer-status").textContent = "Écrivez-nous, nous vous répondrons ici.";
  renderMessages([]);
  await refreshMessages();
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(refreshMessages, 5000);
}
async function boot() {
  if (!slug) { alertUser("Lien de chat invalide. Vérifiez le lien fourni par l'entreprise.", "error"); $("customer-status").textContent = "Lien invalide"; return; }
  try {
    const { brand } = await call("config");
    brandColor = brand.color || "#2563eb";
    welcomeText = brand.welcome || welcomeText;
    document.documentElement.style.setProperty("--brand-color", brandColor);
    $("customer-company").textContent = brand.name || "Chat de l'entreprise";
    if (brand.logoUrl) { const logo = document.createElement("img"); logo.className = "customer-logo-img"; logo.src = brand.logoUrl; logo.alt = (brand.name || "Entreprise") + " — logo"; $("customer-logo").replaceChildren(logo); } else { $("customer-logo").textContent = (brand.name || "E").trim().slice(0, 1).toUpperCase(); }
    $("customer-status").textContent = brand.welcome || "Comment pouvons-nous vous aider ?";
    const saved = localStorage.getItem("eloogo-chat-visitor-" + slug);
    if (saved) { try { await startConversation(); } catch (error) { alertUser(error.message, "error"); $("visitor-form").hidden = false; } }
    else $("visitor-form").hidden = false;
  } catch (error) { alertUser(error.message || "Le chat de cette entreprise n'est pas disponible.", "error"); $("customer-status").textContent = "Service indisponible"; }
}
$("visitor-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.submitter; button.disabled = true; button.textContent = "Connexion…";
  try { await startConversation($("visitor-name").value.trim(), $("visitor-email").value.trim()); }
  catch (error) { alertUser(error.message, "error"); }
  finally { button.disabled = false; button.textContent = "Commencer la conversation →"; }
});
$("customer-send-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const message = $("customer-message").value.trim(); if (!message) return;
  const button = $("customer-send-button"); button.disabled = true;
  try { await call("send", { visitorToken, conversationId, message }); $("customer-message").value = ""; await refreshMessages(); }
  catch (error) { alertUser(error.message, "error"); }
  finally { button.disabled = false; $("customer-message").focus(); }
});
window.addEventListener("beforeunload", () => { if (pollTimer) clearInterval(pollTimer); });
boot();