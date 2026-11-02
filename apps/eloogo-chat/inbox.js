import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
const app = document.querySelector(".inbox-app");
const safe = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const show = (message, kind = "info") => { const el = $("inbox-alert"); el.textContent = message; el.className = "saas-alert " + kind; el.hidden = false; };
const timeText = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  const datePart = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
  const timePart = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  const rawZone = new Intl.DateTimeFormat("en-US", { timeZoneName: "shortOffset" }).formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
  const zonePart = rawZone === "GMT+0" || rawZone === "GMT-0" ? "GMT" : rawZone;
  return `${datePart}, ${timePart} ${zonePart}`;
};
let user = null, organizations = [], organization = null, conversations = [], members = [], activeConversation = null, filter = "all", pollTimer = null, lastMessageSignature = "";
async function boot() {
  const { data: { user: currentUser }, error } = await supabase.auth.getUser();
  if (error || !currentUser) { location.replace("/auth?mode=login&next=" + encodeURIComponent(location.pathname + location.search)); return; }
  user = currentUser; $("inbox-user").textContent = user.email || "";
  const { data, error: orgError } = await supabase.from("organizations").select("id,name,slug,status").order("name");
  if (orgError || !data?.length) { show(orgError?.message || "Créez d'abord une entreprise dans votre espace.", "error"); return; }
  organizations = data;
  const requested = new URLSearchParams(location.search).get("org");
  $("inbox-org").innerHTML = organizations.map((o) => '<option value="' + safe(o.id) + '">' + safe(o.name) + '</option>').join("");
  organization = organizations.find((o) => o.id === requested) || organizations[0];
  $("inbox-org").value = organization.id;
  $("inbox-org").addEventListener("change", async () => {
    organization = organizations.find((o) => o.id === $("inbox-org").value);
    activeConversation = null; await loadMembers(); await loadConversations(); showListView();
  });
  document.querySelectorAll(".inbox-filter").forEach((b) => b.addEventListener("click", () => {
    filter = b.dataset.filter; document.querySelectorAll(".inbox-filter").forEach((x) => x.classList.toggle("active", x === b)); renderConversations();
  }));
  $("new-team-chat").addEventListener("click", openNewChat);
  $("empty-new-chat").addEventListener("click", openNewChat);
  $("close-new-chat").addEventListener("click", closeNewChat);
  $("new-chat-modal").addEventListener("click", (event) => { if (event.target === $("new-chat-modal")) closeNewChat(); });
  $("new-chat-form").addEventListener("submit", createTeamChat);
  $("inbox-send-form").addEventListener("submit", sendMessage);
  $("resolve-chat").addEventListener("click", resolveConversation);
  await loadMembers(); await loadConversations();
  pollTimer = setInterval(async () => { await loadConversations(true); if (activeConversation) await loadMessages(true); }, 5000);
}
async function loadMembers() {
  const { data, error } = await supabase.from("organization_members").select("user_id,role,status").eq("organization_id", organization.id).eq("status", "active");
  if (error) { members = []; show("Liste des membres indisponible : " + error.message, "error"); return; }
  const memberRows = data || [];
  const ids = memberRows.map((m) => m.user_id);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,display_name").in("id", ids) : { data: [] };
  const profileMap = new Map((profiles || []).map((p) => [p.id, p.display_name]));
  members = memberRows.map((m) => ({ ...m, name: profileMap.get(m.user_id) || (m.user_id === user.id ? user.email : "Collaborateur") })).filter((m) => m.user_id !== user.id);
}
async function loadConversations(silent = false) {
  const { data, error } = await supabase.from("conversations").select("id,organization_id,channel,subject,status,priority,assigned_to,last_message_at,created_at,contact_id,customer_contacts(display_name,email)")
    .eq("organization_id", organization.id).order("last_message_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(100);
  if (error) { if (!silent) show("Impossible de charger les conversations : " + error.message, "error"); return; }
  conversations = data || []; renderConversations();
  if (activeConversation) {
    const fresh = conversations.find((c) => c.id === activeConversation.id);
    if (fresh) activeConversation = fresh;
    else { activeConversation = null; showListView(); }
  }
}
function renderConversations() {
  const filtered = conversations.filter((c) => filter === "all" || (filter === "web" ? c.channel !== "internal" : c.channel === "internal"));
  $("conversation-list").innerHTML = filtered.map((c) => {
    const title = c.channel === "internal" ? (c.subject || "Discussion d'équipe") : (c.customer_contacts?.display_name || c.customer_contacts?.email || c.subject || "Client du site");
    const preview = c.channel === "internal" ? "Conversation entre collaborateurs" : (c.status === "resolved" ? "Conversation résolue" : "Conversation client");
    return '<button class="conversation-item ' + (activeConversation?.id === c.id ? "active" : "") + '" data-conversation="' + safe(c.id) + '" data-channel="' + safe(c.channel) + '"><span class="conversation-avatar">' + (c.channel === "internal" ? "É" : "C") + '</span><span class="conversation-preview"><strong>' + safe(title) + '</strong><p>' + safe(preview) + '</p><span class="conversation-tag">' + (c.channel === "internal" ? "Équipe" : "Client") + " · " + safe(c.status) + '</span></span><span class="conversation-meta">' + safe(timeText(c.last_message_at || c.created_at)) + '</span></button>';
  }).join("") || '<p class="admin-empty">Aucune conversation pour ce filtre.</p>';
  $("conversation-list").querySelectorAll("[data-conversation]").forEach((button) => button.addEventListener("click", () => openConversation(button.dataset.conversation)));
}
async function openConversation(id) {
  activeConversation = conversations.find((c) => c.id === id); if (!activeConversation) return;
  $("inbox-empty").hidden = true; $("active-chat").hidden = false; app.classList.add("chat-open");
  $("active-chat-title").textContent = activeConversation.channel === "internal" ? (activeConversation.subject || "Discussion d'équipe") : (activeConversation.customer_contacts?.display_name || activeConversation.customer_contacts?.email || "Client du site");
  $("active-chat-kind").textContent = activeConversation.channel === "internal" ? "MESSAGERIE D'ÉQUIPE" : "SUPPORT CLIENT";
  $("active-chat-subtitle").textContent = activeConversation.channel === "internal" ? "Discussion privée entre collaborateurs" : "Conversation reçue depuis votre page publique";
  $("resolve-chat").hidden = activeConversation.channel === "internal" || activeConversation.status === "resolved" || activeConversation.status === "closed";
  lastMessageSignature = ""; await loadMessages(); renderConversations();
}
function showListView() {
  app.classList.remove("chat-open"); $("active-chat").hidden = true; $("inbox-empty").hidden = false;
}
async function loadMessages(silent = false) {
  if (!activeConversation) return;
  const { data, error } = await supabase.from("messages").select("id,body,sender_id,sender_kind,created_at")
    .eq("organization_id", organization.id).eq("conversation_id", activeConversation.id).is("deleted_at", null).order("created_at", { ascending: true }).limit(200);
  if (error) { if (!silent) show("Impossible de charger les messages : " + error.message, "error"); return; }
  const messages = data || [];
  const signature = messages.map((m) => m.id + ":" + m.created_at).join("|");
  if (signature === lastMessageSignature) return;
  lastMessageSignature = signature;
  const panel = $("inbox-messages"); panel.replaceChildren();
  if (!messages.length) { const empty = document.createElement("p"); empty.className = "customer-empty"; empty.textContent = "Commencez la conversation en envoyant le premier message."; panel.append(empty); return; }
  for (const m of messages) {
    const bubble = document.createElement("article"); bubble.className = "inbox-message" + (m.sender_id === user.id ? " mine" : "");
    const author = document.createElement("div"); author.className = "inbox-message-author"; author.textContent = m.sender_kind === "customer" ? "Client" : m.sender_id === user.id ? "Vous" : "Équipe"; bubble.append(author);
    const body = document.createElement("div"); body.textContent = m.body; bubble.append(body);
    const time = document.createElement("time"); time.textContent = timeText(m.created_at); bubble.append(time); panel.append(bubble);
  }
  panel.scrollTop = panel.scrollHeight;
}
function openNewChat() {
  $("team-member-list").innerHTML = members.map((m) => '<label class="team-member-option"><input type="checkbox" name="participants" value="' + safe(m.user_id) + '"><span><strong>' + safe(m.name) + '</strong><small>' + safe(m.role) + '</small></span></label>').join("") || '<p class="admin-empty">Invitez d’abord des collaborateurs depuis les paramètres de votre entreprise.</p>';
  $("new-chat-modal").hidden = false; $("new-chat-subject").focus();
}
function closeNewChat() { $("new-chat-modal").hidden = true; }
async function createTeamChat(event) {
  event.preventDefault();
  const title = $("new-chat-subject").value.trim();
  const selected = [...$("team-member-list").querySelectorAll('input[name="participants"]:checked')].map((input) => input.value);
  if (!title) return;
  if (!selected.length) { show("Choisissez au moins un collaborateur pour la conversation.", "error"); return; }
  const button = event.submitter; button.disabled = true;
  try {
    const { data: conversation, error } = await supabase.from("conversations").insert({ organization_id: organization.id, channel: "internal", subject: title, created_by: user.id, status: "open" }).select("id,organization_id,channel,subject,status,priority,assigned_to,last_message_at,created_at,contact_id").single();
    if (error) throw error;
    const participants = [user.id, ...selected].map((user_id) => ({ conversation_id: conversation.id, user_id, participant_role: user_id === user.id ? "owner" : "member" }));
    const { error: participantError } = await supabase.from("conversation_participants").insert(participants);
    if (participantError) throw participantError;
    const firstMessage = $("new-chat-first-message").value.trim();
    if (firstMessage) {
      const { error: messageError } = await supabase.from("messages").insert({ conversation_id: conversation.id, organization_id: organization.id, sender_id: user.id, sender_kind: "agent", body: firstMessage });
      if (messageError) throw messageError;
      await supabase.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", conversation.id);
    }
    $("new-chat-form").reset(); closeNewChat(); await loadConversations(); await openConversation(conversation.id);
  } catch (error) { show(error.message || "Impossible de créer la conversation.", "error"); }
  finally { button.disabled = false; }
}
async function sendMessage(event) {
  event.preventDefault(); if (!activeConversation) return;
  const body = $("inbox-message").value.trim(); if (!body) return;
  const button = $("inbox-send"); button.disabled = true;
  try {
    const { error } = await supabase.from("messages").insert({ conversation_id: activeConversation.id, organization_id: organization.id, sender_id: user.id, sender_kind: "agent", body });
    if (error) throw error;
    const now = new Date().toISOString();
    await supabase.from("conversations").update({ last_message_at: now, updated_at: now }).eq("id", activeConversation.id).eq("organization_id", organization.id);
    $("inbox-message").value = ""; await loadMessages(); await loadConversations(true);
  } catch (error) { show(error.message || "Message non envoyé.", "error"); }
  finally { button.disabled = false; $("inbox-message").focus(); }
}
async function resolveConversation() {
  if (!activeConversation) return;
  const { error } = await supabase.from("conversations").update({ status: "resolved", updated_at: new Date().toISOString() }).eq("id", activeConversation.id).eq("organization_id", organization.id);
  if (error) { show(error.message || "Impossible de résoudre la conversation.", "error"); return; }
  await loadConversations(); openConversation(activeConversation.id);
}
window.addEventListener("beforeunload", () => { if (pollTimer) clearInterval(pollTimer); });
boot();