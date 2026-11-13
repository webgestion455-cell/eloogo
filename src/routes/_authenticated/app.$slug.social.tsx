import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Facebook, Instagram, Music2, Share2, ExternalLink, Link2, Send, Trash2, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/i18n";

const searchSchema = z.object({ social_connected: z.string().optional(), social_error: z.string().optional(), social_selection: z.string().optional() });
type SocialAccount = {
  id: string; provider: "facebook" | "instagram" | "tiktok"; account_type: string;
  account_name: string; username: string | null; status: string; token_expires_at: string | null; privacy_level_options?: string[]; publish_enabled: boolean; publish_sources?: string[]; picture_url?: string | null; category?: string | null;
};
type Product = { id: string; title: string; amount: number | null; status: string | null; data: Record<string, unknown> };
type MenuItem = { id: string; name: string; description: string | null; price: number; image_url: string | null; available: boolean };
type SocialCandidate = { id: string; provider: "facebook" | "instagram"; account_type: string; account_name: string; username: string | null; picture_url?: string | null; category?: string | null; facebook_page_name?: string | null };
type SocialData = { candidates: SocialCandidate[]; accounts: SocialAccount[]; publications: { id: string; provider: string; status: string; caption: string; destination_url: string; external_post_url: string | null; created_at: string; error_code: string | null }[] };

export const Route = createFileRoute("/_authenticated/app/$slug/social")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Réseaux sociaux — ElooGo" }, { name: "description", content: "Connectez vos réseaux sociaux et diffusez vos produits." }] }),
  component: SocialCommercePage,
});

async function apiRequest<T>(method: "GET" | "POST", tenantId: string, body?: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Session expirée. Reconnectez-vous.");
  const url = method === "GET" ? "/api/social?tenantId=" + encodeURIComponent(tenantId) : "/api/social";
  const response = await fetch(url, {
    method,
    headers: { Authorization: "Bearer " + token, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
    ...(method === "POST" ? { body: JSON.stringify({ ...body, tenantId }) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || result.error || "Opération indisponible.");
  return result as T;
}

function platformName(provider: string) {
  return provider === "facebook" ? "Facebook" : provider === "instagram" ? "Instagram" : "TikTok";
}
function platformIcon(provider: string) {
  if (provider === "facebook") return Facebook;
  if (provider === "instagram") return Instagram;
  return Music2;
}
function accountHint(account: SocialAccount) {
  if (account.provider === "facebook") return "Publication avec lien d'achat cliquable";
  if (account.provider === "instagram") return "Publication photo. Les liens en légende ne sont pas cliquables";
  return "Lien non cliquable dans la légende ; ajoutez le site ElooGo dans la bio TikTok";
}

function SocialCommercePage() {
  const { tenant, can } = useTenant();
  const socialEligible = ["commerce", "fashion", "restaurant", "hotel", "construction", "school", "clinic"].includes(tenant.sector);
  const siteOnly = ["construction", "school"].includes(tenant.sector);
  const sourceOptions = siteOnly ? [] : tenant.sector === "restaurant" ? ["menu_item"] : tenant.sector === "hotel" ? ["room"] : tenant.sector === "clinic" ? ["service"] : ["product"];
  const sourceLabels: Record<string, string> = { product: "Produits", menu_item: "Plats & menus", room: "Chambres", service: "Prestations" };
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [selectedProduct, setSelectedProduct] = useState("__site__");
  const [caption, setCaption] = useState("");
  const [privacyLevel, setPrivacyLevel] = useState("PUBLIC_TO_EVERYONE");
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [catalogFeedUrl, setCatalogFeedUrl] = useState("");
  const metaSelectionFocused = useRef(false);

  const accountsQuery = useQuery({
    queryKey: ["social-accounts", tenant.id],
    queryFn: () => apiRequest<SocialData>("GET", tenant.id),
    retry: 1,
    refetchInterval: (query) => query.state.data?.publications.some((post) => post.status === "publishing") ? 10000 : false,
  });
  const productsQuery = useQuery({
    queryKey: ["social-products", tenant.id],
    queryFn: async () => {
      const { data, error } = await db.from("records").select("id,title,amount,status,data")
        .eq("tenant_id", tenant.id).eq("kind", "product").eq("is_public", true)
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as Product[];
    },
    enabled: ["commerce", "fashion"].includes(tenant.sector),
  });
  const roomQuery = useQuery({ queryKey: ["social-rooms", tenant.id], queryFn: async () => { const { data, error } = await db.from("records").select("id,title,amount,status,data").eq("tenant_id", tenant.id).eq("kind", "room").eq("is_public", true).eq("status", "disponible").order("created_at", { ascending: false }).limit(100); if (error) throw error; return (data ?? []) as Product[]; }, enabled: tenant.sector === "hotel" });
  const serviceQuery = useQuery({ queryKey: ["social-services", tenant.id], queryFn: async () => { const { data, error } = await db.from("records").select("id,title,amount,status,data").eq("tenant_id", tenant.id).eq("kind", "service").eq("is_public", true).order("created_at", { ascending: false }).limit(100); if (error) throw error; return (data ?? []) as Product[]; }, enabled: tenant.sector === "clinic" });
  const accounts = accountsQuery.data?.accounts ?? [];
  const activeAccounts = useMemo(() => accounts.filter((a) => a.status === "active"), [accounts]);
  const products = productsQuery.data ?? [];
  const menuQuery = useQuery({ queryKey: ["social-menu", tenant.id], queryFn: async () => { const { data, error } = await db.from("menu_items").select("id,name,description,price,image_url,available").eq("tenant_id", tenant.id).eq("available", true).order("sort").limit(100); if (error) throw error; return (data ?? []) as MenuItem[]; }, enabled: tenant.sector === "restaurant" });
  const menuItems = menuQuery.data ?? [];
  const rooms = roomQuery.data ?? [];
  const services = serviceQuery.data ?? [];
  const chosenMenuItem = selectedProduct.startsWith("menu:") ? menuItems.find((item) => item.id === selectedProduct.slice(5)) : undefined;
  const chosenRoom = selectedProduct.startsWith("room:") ? rooms.find((item) => item.id === selectedProduct.slice(5)) : undefined;
  const chosenService = selectedProduct.startsWith("service:") ? services.find((item) => item.id === selectedProduct.slice(8)) : undefined;
  const chosenProduct = products.find((p) => p.id === selectedProduct);
  const selectedSourceType = selectedProduct.startsWith("menu:") ? "menu_item" : selectedProduct.startsWith("room:") ? "room" : selectedProduct.startsWith("service:") ? "service" : selectedProduct === "__site__" ? "site" : "product";
  const eligibleAccounts = activeAccounts.filter((account) => account.account_type !== "facebook_profile");
  const chosenAccount = eligibleAccounts.find((a) => a.id === selectedAccount);
  useEffect(() => {
    if (chosenAccount?.provider === "tiktok") {
      const options = chosenAccount.privacy_level_options ?? [];
      setPrivacyLevel(options.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : options[0] ?? "SELF_ONLY");
    } else setPrivacyLevel("PUBLIC_TO_EVERYONE");
  }, [selectedAccount, chosenAccount?.provider, chosenAccount?.privacy_level_options?.join("|")]);

  useEffect(() => {
    if (search.social_connected) toast.success("Compte " + platformName(search.social_connected) + " connecté.");
    if (search.social_selection) toast.success("Sélectionnez les Pages et comptes Meta à connecter.");
    if (search.social_error) {
      const messages: Record<string, string> = {
        authorization_cancelled: "Connexion annulée.",
        no_eligible_meta_accounts: "Aucun profil Facebook ou aucune Page autorisée détecté. Vérifiez les autorisations accordées à ElooGo.",
        meta_credentials_missing: "Les identifiants Meta ne sont pas encore configurés sur le serveur.",
        tiktok_credentials_missing: "Les identifiants TikTok ne sont pas encore configurés sur le serveur.",
      };
      toast.error(messages[search.social_error] || "Connexion impossible : " + search.social_error);
    }
  }, [search.social_connected, search.social_error]);

  useEffect(() => {
    if (search.social_selection !== "meta" || metaSelectionFocused.current || !(accountsQuery.data?.candidates?.length)) return;
    metaSelectionFocused.current = true;
    const panel = document.getElementById("meta-account-selection");
    if (!panel) return;
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    const heading = panel.querySelector("h3");
    if (heading instanceof HTMLElement) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }, [search.social_selection, accountsQuery.data?.candidates?.length]);

  function socialImage(value: unknown): string {
    if (typeof value !== "string" || !value.trim()) return "";
    const raw = value.trim();
    if (/^https:\/\//i.test(raw)) return raw;
    if (raw.startsWith("/api/public/media/")) return raw;
    if (raw.startsWith(tenant.id + "/")) return "/api/public/media/" + raw;
    return "";
  }

  async function connect(provider: "facebook" | "tiktok") {
    setBusyProvider(provider);
    try {
      const result = await apiRequest<{ authorizationUrl: string }>("POST", tenant.id, { action: "start", provider });
      window.location.assign(result.authorizationUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Connexion impossible.");
      setBusyProvider(null);
    }
  }
  async function generateCatalogFeed() {
    setBusyProvider("catalog-feed");
    try {
      const result = await apiRequest<{ feedUrl: string }>("POST", tenant.id, { action: "create_catalog_feed" });
      setCatalogFeedUrl(result.feedUrl);
      toast.success("Flux catalogue créé. Ajoutez cette URL comme source de données dans Meta Commerce Manager.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Création du flux impossible."); }
    finally { setBusyProvider(null); }
  }
  async function confirmMetaSelection() {
    if (!selectedCandidates.length) return toast.error("Sélectionnez au moins une Page ou un compte Instagram.");
    setBusyProvider("meta-selection");
    try {
      const result = await apiRequest<{ selected: number }>("POST", tenant.id, { action: "select_meta_accounts", candidateIds: selectedCandidates });
      toast.success(result.selected + " destination(s) Meta connectée(s).");
      setSelectedCandidates([]);
      await queryClient.invalidateQueries({ queryKey: ["social-accounts", tenant.id] });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Sélection Meta impossible."); }
    finally { setBusyProvider(null); }
  }
  async function configureAccount(account: SocialAccount, publishEnabled: boolean, publishSources = account.publish_sources ?? ["product", "menu_item", "room", "service"]) {
    setBusyProvider(account.id);
    try { await apiRequest("POST", tenant.id, { action: "configure", accountId: account.id, publishEnabled, publishSources }); toast.success(publishEnabled ? "Destination ajoutée à la synchronisation automatique." : "Destination retirée de la synchronisation automatique."); await queryClient.invalidateQueries({ queryKey: ["social-accounts", tenant.id] }); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Mise à jour impossible."); }
    finally { setBusyProvider(null); }
  }
  async function disconnect(account: SocialAccount) {
    if (!confirm("Déconnecter " + account.account_name + " de " + platformName(account.provider) + " ?")) return;
    setBusyProvider(account.id);
    try {
      await apiRequest("POST", tenant.id, { action: "disconnect", accountId: account.id });
      toast.success("Compte déconnecté.");
      await queryClient.invalidateQueries({ queryKey: ["social-accounts", tenant.id] });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Déconnexion impossible."); }
    finally { setBusyProvider(null); }
  }
  async function publish() {
    if (!selectedAccount || !selectedProduct) return;
    setBusyProvider("publish");
    try {
      const isMenuItem = selectedProduct.startsWith("menu:");
      const isRoom = selectedProduct.startsWith("room:");
      const isService = selectedProduct.startsWith("service:");
      const sourceType = selectedProduct === "__site__" ? "site" : isMenuItem ? "menu_item" : isRoom ? "room" : isService ? "service" : "product";
      await apiRequest("POST", tenant.id, { action: "publish", accountId: selectedAccount, sourceType, ...(isMenuItem ? { menuItemId: selectedProduct.slice(5) } : isRoom || isService ? { recordId: selectedProduct.slice(selectedProduct.indexOf(":") + 1) } : selectedProduct !== "__site__" ? { productId: selectedProduct } : {}), caption: caption.trim() || undefined, ...(chosenAccount?.provider === "tiktok" ? { privacyLevel } : {}) });
      toast.success("Publication envoyée à " + platformName(chosenAccount?.provider || "") + ".");
      setCaption("");
      await queryClient.invalidateQueries({ queryKey: ["social-accounts", tenant.id] });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Publication impossible.";
      if (message.includes("unaudited_client_can_only_post_to_private_accounts")) toast.error("TikTok limite encore cette application aux publications privées. Un audit est nécessaire pour publier publiquement.");
      else if (message.includes("tiktok_privacy_level_not_allowed")) toast.error("Ce niveau de confidentialité n’est pas disponible pour ce compte TikTok.");
      else if (message.includes("product_image_required")) toast.error("Ajoutez une image publique au produit avant de publier sur Instagram ou TikTok.");
      else toast.error(message);
    } finally { setBusyProvider(null); }
  }

  if (!can("settings.manage")) return <Forbidden />;
  if (!socialEligible) return <div className="space-y-3"><PageHeader title="Réseaux sociaux" desc="Cette fonctionnalité n’est pas disponible pour ce secteur d’activité." /><p className="text-sm text-muted-foreground">Social Commerce est réservé aux secteurs Commerce, Mode & couture, Restaurant, Hôtel et à la promotion du site pour le BTP.</p></div>;

  return (
    <div className="space-y-6">
      <PageHeader title="Réseaux sociaux" desc={tenant.sector === "school" ? "Diffusez votre établissement, vos programmes et les informations de préinscription. Les inscriptions restent gérées sur votre site ElooGo." : tenant.sector === "clinic" ? "Diffusez vos prestations et facilitez la prise de rendez-vous, sans publier de données patients." : siteOnly ? "Diffusez votre site et vos réalisations sur Facebook, Instagram et TikTok. Les demandes restent gérées sur votre site ElooGo." : "Diffusez vos produits, votre menu, vos offres et votre vitrine sur Facebook, Instagram et TikTok. Les clients passent commande et paient toujours sur votre site public ElooGo."} />
        {(accountsQuery.data?.candidates?.length ?? 0) > 0 && <div id="meta-account-selection" tabIndex={-1} className="mb-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Choisir les destinations Meta</h3><p className="mt-1 text-sm text-muted-foreground">Sélectionnez le profil Facebook personnel (identification uniquement), les Pages Facebook et les comptes Instagram professionnels admissibles. Aucun compte ne sera ajouté sans votre sélection.</p></div><span className="rounded-full bg-background px-3 py-1 text-xs font-semibold">{accountsQuery.data?.candidates.length} détecté(s)</span></div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(accountsQuery.data?.candidates ?? []).map((candidate) => <label key={candidate.id} className="flex cursor-pointer items-center gap-3 rounded-xl border bg-background p-3">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={selectedCandidates.includes(candidate.id)} onChange={(event) => setSelectedCandidates((current) => event.target.checked ? [...current, candidate.id] : current.filter((id) => id !== candidate.id))} />
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted">{candidate.picture_url ? <img src={candidate.picture_url} alt="" className="h-full w-full object-cover" /> : candidate.provider === "facebook" ? <Facebook className="h-5 w-5" /> : <Instagram className="h-5 w-5" />}</span>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{candidate.account_name}</span><span className="block truncate text-xs text-muted-foreground">{candidate.account_type === "facebook_profile" ? "Facebook · Profil personnel · identification uniquement" : candidate.provider === "instagram" ? "Instagram · Compte professionnel" : "Facebook · Page"}{candidate.username ? " · @" + candidate.username : ""}{candidate.facebook_page_name ? " · Page " + candidate.facebook_page_name : ""}</span></span>
            </label>)}
          </div>
          <Button className="mt-3 w-full sm:w-auto" onClick={() => void confirmMetaSelection()} disabled={!selectedCandidates.length || busyProvider !== null}>{busyProvider === "meta-selection" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Connecter les destinations sélectionnées ({selectedCandidates.length})</Button>
        </div>}
      <section className="border-b border-border/70 pb-6 sm:pb-8">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><Share2 className="h-5 w-5 text-primary" /><h2 className="font-semibold">Synchronisation intelligente</h2></div><p className="mt-2 max-w-2xl text-sm text-muted-foreground">À chaque ajout ou modification d’un produit public ou d’un plat disponible, ElooGo prépare une présentation commerciale et la diffuse sur les Pages Facebook et comptes Instagram activés.</p></div><span className="rounded-full border bg-background px-3 py-1 text-xs font-semibold text-primary">{activeAccounts.some((account) => account.account_type !== "facebook_profile") ? "Automatisation prête" : "À configurer"}</span></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-xl border bg-background/80 p-3"><p className="text-xs text-muted-foreground">Contenus suivis</p><p className="mt-1 text-sm font-semibold">Produits · Menus · Plats</p></div><div className="rounded-xl border bg-background/80 p-3"><p className="text-xs text-muted-foreground">Présentation</p><p className="mt-1 text-sm font-semibold">Description · Prix · Hashtags</p></div><div className="rounded-xl border bg-background/80 p-3"><p className="text-xs text-muted-foreground">Action adaptée</p><p className="mt-1 text-sm font-semibold">Acheter · Commander · Réserver</p></div></div>
      </section>
      {["commerce", "fashion", "restaurant"].includes(tenant.sector) && <section className="border-b border-border/70 pb-6 sm:pb-8">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Catalogue produits pour Meta</h2><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Flux catalogue structuré et actualisé depuis ElooGo : identifiant, titre, description, prix, disponibilité, lien direct et image réelle. Les articles sans image publique sont exclus.</p></div><Button variant="outline" onClick={() => void generateCatalogFeed()} disabled={busyProvider !== null}>{busyProvider === "catalog-feed" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Share2 className="mr-2 h-4 w-4" />}Générer le flux catalogue</Button></div>
        {catalogFeedUrl && <div className="mt-4 space-y-2 rounded-xl border bg-muted/30 p-3"><Label>URL sécurisée du flux catalogue</Label><div className="flex flex-col gap-2 sm:flex-row"><input readOnly value={catalogFeedUrl} className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-xs" /><Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(catalogFeedUrl); toast.success("URL copiée."); }}>Copier</Button></div><p className="text-xs text-muted-foreground">Dans Meta Commerce Manager : Catalogue, Sources de données, Flux de données, Ajouter un flux. Collez cette URL et choisissez une actualisation quotidienne.</p></div>}
      </section>}
      <section className="rounded-2xl border bg-card p-4 shadow-soft sm:p-6">
        <div className="flex items-center gap-2"><Share2 className="h-5 w-5 text-primary" /><h2 className="font-semibold">Comptes connectés</h2></div>
        <p className="mt-1 text-sm text-muted-foreground">Chaque entreprise connecte ses propres comptes. Les profils personnels Facebook sont détectés pour identification uniquement : Meta n’autorise pas leur publication via cette API. Les comptes Instagram personnels ne sont pas exposés par l’API officielle ; seuls les comptes professionnels admissibles peuvent être connectés pour publier.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border/70 bg-muted/20 p-4">
            <div className="flex items-center gap-2"><Facebook className="h-5 w-5" /><Instagram className="h-5 w-5" /><strong>Meta</strong></div>
            <p className="mt-2 text-sm text-muted-foreground">Connectez votre compte Facebook. ElooGo détectera votre profil personnel, vos Pages accessibles et les comptes Instagram professionnels admissibles liés à ces Pages.</p>
            <Button className="mt-3 w-full" variant="outline" onClick={() => void connect("facebook")} disabled={busyProvider !== null}>
              {busyProvider === "facebook" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}Connecter Facebook et Instagram
            </Button>
          </div>
          <div className="rounded-xl border p-4">
            <div className="flex items-center gap-2"><Music2 className="h-5 w-5" /><strong>TikTok</strong></div>
            <p className="mt-2 text-sm text-muted-foreground">Connectez un profil TikTok. La publication publique nécessite l'approbation de l'application par TikTok.</p>
            <Button className="mt-3 w-full" variant="outline" onClick={() => void connect("tiktok")} disabled={busyProvider !== null}>
              {busyProvider === "tiktok" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}Connecter TikTok
            </Button>
          </div>
        </div>
        {accountsQuery.isLoading && <p className="mt-4 text-sm text-muted-foreground">Chargement des comptes…</p>}
        {accountsQuery.isError && <p className="mt-4 text-sm text-destructive">Impossible de charger les connexions. Vérifiez la configuration du module et réessayez.</p>}
        <div className="mt-4 space-y-2">
          {accounts.map((account) => {
            const Icon = platformIcon(account.provider);
            return <div key={account.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-background p-3 sm:flex-row sm:items-center sm:p-4"><div className="flex min-w-0 items-center gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted">{account.picture_url ? <img src={account.picture_url} alt="" className="h-full w-full object-cover" /> : <Icon className="h-5 w-5" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{account.account_name}</p><p className="truncate text-xs text-muted-foreground">{platformName(account.provider)}{account.username ? " · @" + account.username : ""}{account.category ? " · " + account.category : ""}</p></div></div><div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 sm:ml-auto sm:border-0 sm:pt-0">{account.account_type === "facebook_profile" ? <span className="inline-flex items-center rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">Profil personnel · identification uniquement</span> : <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={account.publish_enabled} disabled={busyProvider !== null || account.status !== "active"} onChange={(e) => void configureAccount(account, e.target.checked)} /><span className="font-medium">Synchronisation automatique</span></label>}<div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{account.account_type !== "facebook_profile" && sourceOptions.map((source) => <label key={source} className="flex items-center gap-1"><input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={account.publish_sources?.includes(source) ?? true} disabled={busyProvider !== null || account.status !== "active"} onChange={(e) => void configureAccount(account, account.publish_enabled, (account.publish_sources ?? ["product", "menu_item", "room", "service"]).filter((item) => item !== source).concat(e.target.checked ? [source] : []))} />{sourceLabels[source]}</label>)}</div><div className="flex items-center gap-2"><span className="inline-flex items-center gap-1 text-xs text-success"><CheckCircle2 className="h-3.5 w-3.5" />Connecté</span><Button size="sm" variant="ghost" disabled={busyProvider !== null} onClick={() => void disconnect(account)} aria-label="Déconnecter"><Trash2 className="h-4 w-4" /></Button></div></div></div>;
          })}
          {!accountsQuery.isLoading && accounts.length === 0 && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Aucun compte connecté pour le moment.</p>}
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-4 shadow-soft sm:p-6">
        <div className="flex items-center gap-2"><Send className="h-5 w-5 text-primary" /><h2 className="font-semibold">Publier sur les réseaux</h2></div>
        <p className="mt-1 text-sm text-muted-foreground">{tenant.sector === "school" ? "Partagez votre site, vos programmes et vos informations de préinscription, puis choisissez le réseau social." : tenant.sector === "clinic" ? "Partagez vos prestations et proposez la prise de rendez-vous sur votre site." : siteOnly ? "Partagez votre site public et vos réalisations, puis choisissez le réseau social." : "Partagez votre vitrine publique ou un produit de votre catalogue, puis choisissez le réseau social."}</p>
        <div className="mt-4 grid gap-4">
            <div className="space-y-1.5">
              <Label>Contenu à publier</Label>
              <select className="h-11 w-full rounded-lg border bg-background px-3 text-sm" value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)}>
                <option value="__site__">Partager le site public</option>
                {!siteOnly && products.map((product) => <option key={product.id} value={product.id}>{product.title}{product.amount != null ? " · " + formatMoney(Number(product.amount), tenant.currency) : ""}</option>)}
                {tenant.sector === "restaurant" && menuItems.map((item) => <option key={item.id} value={"menu:" + item.id}>{item.name} · {formatMoney(Number(item.price), tenant.currency)}</option>)}
                {tenant.sector === "hotel" && rooms.map((item) => <option key={item.id} value={"room:" + item.id}>{item.title}{item.amount != null ? " · " + formatMoney(Number(item.amount), tenant.currency) + " / nuit" : ""}</option>)}
                {tenant.sector === "clinic" && services.map((item) => <option key={item.id} value={"service:" + item.id}>{item.title}{item.amount != null ? " · " + formatMoney(Number(item.amount), tenant.currency) : ""}</option>)}
              </select>
              {["commerce", "fashion"].includes(tenant.sector) && products.length === 0 && !productsQuery.isLoading && <p className="text-xs text-muted-foreground">Aucun produit marqué comme public. Vous pouvez tout de même partager votre site.</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Compte de destination</Label>
              <select className="h-11 w-full rounded-lg border bg-background px-3 text-sm" value={selectedAccount} onChange={(e) => setSelectedAccount(e.target.value)}>
                <option value="">Sélectionner un compte connecté…</option>
                {eligibleAccounts.map((account) => <option key={account.id} value={account.id}>{platformName(account.provider)} · {account.account_name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Légende de la publication (facultatif)</Label>
              <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} maxLength={2200} placeholder="Présentez votre produit, ses avantages et invitez les clients à visiter votre boutique…" />
              <p className="text-right text-xs text-muted-foreground">{caption.length}/2200</p>
            </div>
            {selectedProduct === "__site__" && <div className="rounded-xl border p-3"><p className="font-semibold">{tenant.name}</p><p className="mt-1 text-sm text-muted-foreground">Votre vitrine publique ElooGo</p><a className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" href={"/s/" + tenant.slug} target="_blank" rel="noreferrer">Découvrir le site <ExternalLink className="ml-2 h-3.5 w-3.5" /></a></div>}
            {chosenMenuItem && <div className="flex items-center gap-3 rounded-xl border p-3">{socialImage(chosenMenuItem.image_url) ? <img src={socialImage(chosenMenuItem.image_url)} alt={chosenMenuItem.name} className="h-16 w-16 rounded-lg object-cover" /> : <div className="h-16 w-16 rounded-lg bg-muted" />}<div className="min-w-0"><p className="font-semibold">{chosenMenuItem.name}</p><p className="mt-1 text-sm text-muted-foreground">{chosenMenuItem.description || "Plat de votre carte"}</p><p className="mt-1 text-sm font-medium">{formatMoney(Number(chosenMenuItem.price), tenant.currency)}</p><a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug + "/menu/" + chosenMenuItem.id} target="_blank" rel="noreferrer">Commander maintenant <ExternalLink className="ml-1.5 h-3 w-3" /></a></div></div>}
            {chosenRoom && <div className="flex items-center gap-3 rounded-xl border p-3">{socialImage(chosenRoom.data?.image || chosenRoom.data?.image_url) ? <img src={socialImage(chosenRoom.data?.image || chosenRoom.data?.image_url)} alt={chosenRoom.title} className="h-16 w-16 rounded-lg object-cover" /> : <div className="h-16 w-16 rounded-lg bg-muted" />}<div className="min-w-0"><p className="font-semibold">{chosenRoom.title}</p><p className="text-sm text-muted-foreground">Chambre · réservation sur votre site</p>{chosenRoom.amount != null && <p className="mt-1 text-sm font-medium">{formatMoney(Number(chosenRoom.amount), tenant.currency)} / nuit</p>}<a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug} target="_blank" rel="noreferrer">Réserver maintenant <ExternalLink className="ml-1.5 h-3 w-3" /></a></div></div>}
            {chosenService && <div className="flex items-center gap-3 rounded-xl border p-3">{socialImage(chosenService.data?.image || chosenService.data?.image_url) ? <img src={socialImage(chosenService.data?.image || chosenService.data?.image_url)} alt={chosenService.title} className="h-16 w-16 rounded-lg object-cover" /> : <div className="h-16 w-16 rounded-lg bg-muted" />}<div className="min-w-0"><p className="font-semibold">{chosenService.title}</p><p className="text-sm text-muted-foreground">{String(chosenService.data?.description || "Prestation de santé")}</p><a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug} target="_blank" rel="noreferrer">Prendre rendez-vous <ExternalLink className="ml-1.5 h-3 w-3" /></a></div></div>}
            {chosenProduct && <div className="flex items-center gap-3 rounded-xl border p-3">
              {socialImage(chosenProduct.data.image || chosenProduct.data.image_url) ? <img src={socialImage(chosenProduct.data.image || chosenProduct.data.image_url)} alt={chosenProduct.title} className="h-20 w-20 shrink-0 rounded-lg object-cover" /> : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">Sans image</div>}
              <div className="min-w-0"><p className="font-semibold">{chosenProduct.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{chosenProduct.data.description ? String(chosenProduct.data.description) : "Produit ElooGo"}</p>
              {chosenProduct.amount != null && <p className="mt-1 text-sm font-medium">{formatMoney(Number(chosenProduct.amount), tenant.currency)}</p>}
              <a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug + "/produit/" + chosenProduct.id} target="_blank" rel="noreferrer">Acheter maintenant <ExternalLink className="ml-1.5 h-3 w-3" /></a></div>
            </div>}
            {chosenAccount?.provider === "tiktok" && <div className="space-y-1.5">
              <Label>Confidentialité de la publication TikTok</Label>
              <select className="h-11 w-full rounded-lg border bg-background px-3 text-sm" value={privacyLevel} onChange={(e) => setPrivacyLevel(e.target.value)} disabled={!chosenAccount.privacy_level_options?.length}>
                {(chosenAccount.privacy_level_options ?? []).map((option) => <option key={option} value={option}>{option === "PUBLIC_TO_EVERYONE" ? "Public" : option === "MUTUAL_FOLLOW_FRIENDS" ? "Amis mutuels" : option === "FOLLOWER_OF_CREATOR" ? "Abonnés" : "Moi uniquement"}</option>)}
              </select>
              {!chosenAccount.privacy_level_options?.length && <p className="text-xs text-muted-foreground">Impossible de récupérer les options TikTok. Reconnectez le compte puis réessayez.</p>}
            </div>}
            {chosenAccount && <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">{accountHint(chosenAccount)}. Le paiement reste sur le site public du commerçant.</p>}
            <Button onClick={() => void publish()} disabled={!selectedAccount || !selectedProduct || busyProvider !== null || !chosenAccount || (selectedProduct !== "__site__" && !chosenProduct) || (chosenAccount.provider === "tiktok" && !chosenAccount.privacy_level_options?.length)}>
              {busyProvider === "publish" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Publier maintenant
            </Button>
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-4 shadow-soft sm:p-6">
        <div className="flex items-center gap-2"><AlertCircle className="h-5 w-5 text-muted-foreground" /><h2 className="font-semibold">À savoir avant publication</h2></div>
        <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
          <li>• Facebook publie sur une Page professionnelle, avec un lien d'achat cliquable vers le produit ElooGo.</li>
          <li>• Instagram exige un compte professionnel lié à une Page. Les liens dans les légendes ne sont pas cliquables.</li>
          <li>• TikTok : le lien en légende n'est pas cliquable. Ajoutez votre site dans la bio ; la publication publique exige un audit et un domaine d'image vérifié.</li>
          <li>• Les commandes, stocks et paiements restent gérés dans ElooGo. Aucune intégration ne contourne les règles des plateformes.</li>
        </ul>
      </section>

      <section className="rounded-2xl border bg-card p-4 shadow-soft sm:p-6">
        <h2 className="font-semibold">Historique des publications</h2>
        <div className="mt-3 space-y-2">
          {(accountsQuery.data?.publications ?? []).map((post) => <div key={post.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
            <span className="font-medium">{platformName(post.provider)}</span>
            <span className="text-muted-foreground">{post.status === "published" ? "Publié" : post.status === "publishing" ? "En cours" : post.status === "failed" ? "Échec" : "Brouillon"}</span>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{post.caption}</span>
            {post.external_post_url && <a href={post.external_post_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline"><ExternalLink className="h-3 w-3" />Voir</a>}
            {post.error_code && <span className="w-full text-xs text-destructive">{post.error_code}</span>}
          </div>)}
          {!accountsQuery.isLoading && (accountsQuery.data?.publications.length ?? 0) === 0 && <p className="text-sm text-muted-foreground">Aucune publication pour le moment.</p>}
        </div>
      </section>
    </div>
  );
}
