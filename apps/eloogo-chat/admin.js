import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
$("year") && ($("year").textContent = String(new Date().getFullYear()));
const show = (message, kind = "info") => { const el = $("admin-alert"); el.textContent = message; el.className = "saas-alert " + kind; el.hidden = false; };
const safe = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let orgs = [], plans = [];
const dateText = (value) => value ? new Date(value).toLocaleDateString("fr-FR") : "—";
async function loadOrgs() {
  const { data, error } = await supabase.from("organizations").select("id,name,slug,status,created_at").order("created_at", { ascending: false });
  if (error) throw error; orgs = data || [];
  $("stat-orgs").textContent = String(orgs.length);
  $("stat-active").textContent = String(orgs.filter((x) => x.status === "active").length);
  $("stat-suspended").textContent = String(orgs.filter((x) => x.status === "suspended").length);
  renderOrgs();
}
function renderOrgs() {
  const q = $("admin-search").value.trim().toLowerCase();
  const rows = orgs.filter((o) => (o.name + " " + o.slug).toLowerCase().includes(q));
  $("admin-org-rows").innerHTML = rows.map((o) => '<tr><td><strong>' + safe(o.name) + '</strong><small>' + safe(o.id) + '</small></td><td>' + safe(o.slug) + '</td><td><span class="status-pill ' + (o.status === "active" ? "status-active" : o.status === "suspended" ? "status-suspended" : "status-other") + '">' + safe(o.status) + '</span></td><td>' + safe(dateText(o.created_at)) + '</td><td><button class="admin-action ' + (o.status === "active" ? "danger" : "safe") + '" data-org-status="' + safe(o.id) + '" data-next="' + (o.status === "active" ? "suspended" : "active") + '">' + (o.status === "active" ? "Suspendre" : "Réactiver") + '</button></td></tr>').join("") || '<tr><td colspan="5" class="admin-empty">Aucune entreprise trouvée.</td></tr>';
  $("admin-org-rows").querySelectorAll("[data-org-status]").forEach((button) => button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const { error } = await supabase.from("organizations").update({ status: button.dataset.next, updated_at: new Date().toISOString() }).eq("id", button.dataset.orgStatus);
      if (error) throw error; show("Statut de l'entreprise mis à jour.", "success"); await loadOrgs();
    } catch (error) { show(error.message || "Mise à jour impossible.", "error"); button.disabled = false; }
  }));
}

async function loadSubscriptions() {
  const { data, error } = await supabase.from("organization_subscriptions")
    .select("id,status,billing_interval,current_period_end,created_at,organizations(name,slug),plans(name,code)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const subscriptions = data || [];
  const states = ["trialing", "active", "past_due", "canceled", "expired", "suspended"];
  const tbody = $("admin-subscription-rows");
  tbody.innerHTML = subscriptions.map((sub) => {
    const options = states.map((state) => '<option value="' + state + '" ' + (sub.status === state ? "selected" : "") + '>' + state + '</option>').join("");
    return '<tr><td><strong>' + safe(sub.organizations?.name || "Entreprise") + '</strong><small>' + safe(sub.organizations?.slug || "") + '</small></td><td>' + safe(sub.plans?.name || "—") + '</td><td><select data-sub-status="' + safe(sub.id) + '">' + options + '</select></td><td>' + safe(dateText(sub.current_period_end)) + '</td><td><button class="admin-action" data-save-sub="' + safe(sub.id) + '">Enregistrer</button></td></tr>';
  }).join("") || '<tr><td colspan="5" class="admin-empty">Aucun abonnement enregistré.</td></tr>';
  tbody.querySelectorAll("[data-save-sub]").forEach((button) => button.addEventListener("click", async () => {
    const select = tbody.querySelector('[data-sub-status="' + button.dataset.saveSub + '"]');
    button.disabled = true;
    try {
      const { error } = await supabase.from("organization_subscriptions").update({ status: select.value, updated_at: new Date().toISOString() }).eq("id", button.dataset.saveSub);
      if (error) throw error;
      show("Statut d'abonnement mis à jour.", "success");
      await loadSubscriptions();
    } catch (error) {
      show(error.message || "Mise à jour impossible.", "error");
      button.disabled = false;
    }
  }));
}

async function loadPlans() {
  const { data, error } = await supabase.from("plans").select("id,code,name,price_monthly,price_yearly,max_agents,max_conversations_month,is_active").order("price_monthly");
  if (error) throw error; plans = data || []; $("stat-plans").textContent = String(plans.length); renderPlans();
}
function renderPlans() {
  $("admin-plan-rows").innerHTML = plans.map((p) => '<tr data-plan="' + safe(p.id) + '"><td><strong>' + safe(p.name) + '</strong><small>' + safe(p.code) + '</small></td><td><input type="number" min="0" step="0.01" data-field="price_monthly" value="' + safe(p.price_monthly) + '"></td><td><input type="number" min="0" step="0.01" data-field="price_yearly" value="' + safe(p.price_yearly) + '"></td><td><input type="number" min="1" step="1" data-field="max_agents" value="' + safe(p.max_agents) + '"></td><td><input type="number" min="1" step="1" data-field="max_conversations_month" value="' + safe(p.max_conversations_month) + '"></td><td>' + (p.is_active ? "Oui" : "Non") + '</td><td><button class="admin-action" data-save-plan="' + safe(p.id) + '">Enregistrer</button></td></tr>').join("") || '<tr><td colspan="7" class="admin-empty">Aucun plan configuré.</td></tr>';
  $("admin-plan-rows").querySelectorAll("[data-save-plan]").forEach((button) => button.addEventListener("click", async () => {
    const row = button.closest("tr"); const payload = {};
    row.querySelectorAll("[data-field]").forEach((input) => { payload[input.dataset.field] = Number(input.value); });
    if (Object.values(payload).some((v) => !Number.isFinite(v) || v < 0)) { show("Vérifiez les montants et limites.", "error"); return; }
    button.disabled = true;
    try {
      const { error } = await supabase.from("plans").update(payload).eq("id", button.dataset.savePlan);
      if (error) throw error; show("Offre mise à jour. Aucun paiement n'a été déclenché.", "success"); await loadPlans();
    } catch (error) { show(error.message || "Mise à jour du plan impossible.", "error"); button.disabled = false; }
  }));
}
async function boot() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) { location.replace("/auth.html?mode=login&next=" + encodeURIComponent("/admin.html")); return; }
  $("admin-email").textContent = user.email || "";
  const { data: adminRole, error } = await supabase.from("platform_admins").select("role").eq("user_id", user.id).maybeSingle();
  if (error || !adminRole) { $("admin-denied").hidden = false; return; }
  $("admin-content").hidden = false;
  try { await Promise.all([loadOrgs(), loadPlans(), loadSubscriptions()]); }
  catch (error) { show(error.message || "Chargement des données administratives impossible.", "error"); }
}
$("admin-search").addEventListener("input", renderOrgs);
boot();