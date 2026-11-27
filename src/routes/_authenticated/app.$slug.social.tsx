import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Facebook, Instagram, Music2, Share2, ExternalLink, Send, Trash2, CheckCircle2, Loader2, Users, History, Package, PenSquare } from "lucide-react";
import { z } from "zod";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/i18n";
import { prepareVideoForElooGo, type PreparedVideoInfo } from "@/lib/video.functions";

const searchSchema = z.object({ social_connected: z.string().optional(), social_error: z.string().optional(), social_selection: z.string().optional(), tiktokSandbox: z.coerce.string().optional() });
type SocialAccount = {
  id: string; provider: "facebook" | "instagram" | "tiktok"; account_type: string;
  account_name: string; username: string | null; status: string; token_expires_at: string | null; privacy_level_options?: string[]; publish_enabled: boolean; publish_sources?: string[]; picture_url?: string | null; category?: string | null; creator_info?: { creator_nickname?: string | null; creator_username?: string | null; comment_disabled?: boolean; duet_disabled?: boolean; stitch_disabled?: boolean; creator_can_post?: boolean; max_video_post_duration_sec?: number } | null;
};
type Product = { id: string; title: string; amount: number | null; status: string | null; data: Record<string, unknown> };
type MenuItem = { id: string; name: string; description: string | null; price: number; image_url: string | null; available: boolean };
type SocialCandidate = { id: string; provider: "facebook" | "instagram"; account_type: string; account_name: string; username: string | null; picture_url?: string | null; category?: string | null; facebook_page_name?: string | null };
type SocialPublication = { id: string; provider: string; status: string; caption: string; destination_url: string; external_post_url: string | null; created_at: string; error_code: string | null; source_type: string; source_id: string | null };
type SocialData = { candidates: SocialCandidate[]; accounts: SocialAccount[]; publications: SocialPublication[] };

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

function SocialCommercePage() {
  const { tenant, can } = useTenant();
  const socialEligible = ["commerce", "fashion", "restaurant", "hotel", "construction", "school", "clinic"].includes(tenant.sector);
  const siteOnly = ["construction", "school"].includes(tenant.sector);
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const [activeView, setActiveView] = useState<"accounts" | "publish" | "history" | "catalog">("accounts");
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [selectedProduct, setSelectedProduct] = useState("__site__");
  const [caption, setCaption] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoInfo, setVideoInfo] = useState<PreparedVideoInfo | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState("");
  const [privacyLevel, setPrivacyLevel] = useState("");
  const [tiktokConsent, setTiktokConsent] = useState(false);
  const [allowComment, setAllowComment] = useState(false);
  const [allowDuet, setAllowDuet] = useState(false);
  const [allowStitch, setAllowStitch] = useState(false);
  const [commercialDisclosure, setCommercialDisclosure] = useState(false);
  const [brandOrganicToggle, setBrandOrganicToggle] = useState(false);
  const [brandContentToggle, setBrandContentToggle] = useState(false);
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
  const tiktokAuditRequired = (accountsQuery.data?.publications ?? []).some((post) => post.provider === "tiktok" && Boolean(post.error_code?.includes("unaudited_client_can_only_post_to_private_accounts")));
  const selectedMediaValue = chosenMenuItem?.image_url || chosenRoom?.data?.image || chosenRoom?.data?.image_url || chosenService?.data?.image || chosenService?.data?.image_url || chosenProduct?.data?.image || chosenProduct?.data?.image_url || "";
  const selectedMediaIsVideo = typeof selectedMediaValue === "string" && /\.(mp4|mov|webm)(?:[?#]|$)/i.test(selectedMediaValue);
  useEffect(() => {
    setPrivacyLevel(""); setTiktokConsent(false); setAllowComment(false); setAllowDuet(false); setAllowStitch(false);
    setCommercialDisclosure(false); setBrandOrganicToggle(false); setBrandContentToggle(false);
    setVideoFile(null); setVideoInfo(null);
  }, [selectedAccount, selectedProduct]);
  useEffect(() => {
    if (!videoFile) { setVideoPreviewUrl(""); return; }
    const objectUrl = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [videoFile]);
  useEffect(() => {
    if (chosenAccount?.provider !== "tiktok") return;
    const title = chosenMenuItem?.name || chosenRoom?.title || chosenService?.title || chosenProduct?.title || tenant.name;
    const description = chosenMenuItem?.description || chosenRoom?.data?.description || chosenService?.data?.description || chosenProduct?.data?.description || "";
    setCaption([title, typeof description === "string" ? description : ""].filter(Boolean).join("\n\n").slice(0, 2200));
  }, [selectedAccount, selectedProduct, chosenMenuItem?.name, chosenRoom?.title, chosenService?.title, chosenProduct?.title]);

  useEffect(() => {
    if (search.social_connected) toast.success("Compte " + platformName(search.social_connected) + " connecté.");
    if (search.social_selection) toast.success("Sélectionnez les comptes à connecter.");
    if (search.social_error) {
      const messages: Record<string, string> = {
        authorization_cancelled: "Connexion annulée.",
        no_eligible_meta_accounts: "Aucun compte Meta accessible. Vérifiez les autorisations accordées à ElooGo.",
        instagram_credentials_missing: "La connexion Instagram nécessite les identifiants de l’application Instagram dans la configuration ElooGo.",
        instagram_professional_account_required: "Ce compte Instagram doit être configuré en professionnel (Business ou Créateur).",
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

  function socialPreview(value: unknown, alt: string, className: string) {
    const src = socialImage(value);
    if (!src) return <div className={className + " bg-muted"} />;
    return /\.(mp4|mov|webm)(?:[?#]|$)/i.test(src)
      ? <video src={src} aria-label={alt} className={className} controls playsInline preload="metadata" />
      : <img src={src} alt={alt} className={className} />;
  }

  async function connect(provider: "facebook" | "instagram" | "tiktok", environment: "production" | "sandbox" = "production") {
    setBusyProvider(provider);
    try {
      const result = await apiRequest<{ authorizationUrl: string }>("POST", tenant.id, { action: "start", provider, ...(provider === "tiktok" ? { environment } : {}) });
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
    if (!selectedCandidates.length) return toast.error("Sélectionnez au moins un compte.");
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
  function continueTikTokPublication(post: SocialPublication) {
    setActiveView("publish");
    const account = eligibleAccounts.find((item) => item.provider === "tiktok");
    if (!account) {
      toast.error("Aucun compte TikTok actif n’est connecté. Reconnectez votre compte TikTok.");
      return;
    }
    const productValue = post.source_type === "menu_item" ? "menu:" + (post.source_id || "")
      : post.source_type === "room" ? "room:" + (post.source_id || "")
      : post.source_type === "service" ? "service:" + (post.source_id || "")
      : post.source_type === "product" ? (post.source_id || "")
      : "__site__";
    setSelectedAccount(account.id);
    setSelectedProduct(productValue);
    setCaption("");
    toast.info("Contenu sélectionné. Vérifiez la légende, choisissez la confidentialité et confirmez la publication TikTok.");
  }

  async function publish() {
    if (!selectedAccount || !selectedProduct) return;
    if (chosenAccount?.provider === "tiktok" && selectedMediaIsVideo && !videoFile) return toast.error("Pour vérifier la durée et publier cette vidéo, sélectionnez aussi le fichier vidéo original.");
    if (chosenAccount?.provider === "tiktok" && chosenAccount.creator_info?.creator_can_post === false) return toast.error("Ce compte TikTok ne peut pas publier pour le moment. Réessayez plus tard.");
    if (chosenAccount?.provider === "tiktok" && (!tiktokConsent || !privacyLevel)) return toast.error("Choisissez la confidentialité et confirmez explicitement l’envoi à TikTok.");
    if (chosenAccount?.provider === "tiktok" && commercialDisclosure && !brandOrganicToggle && !brandContentToggle) return toast.error("Précisez si ce contenu promeut votre marque ou une marque partenaire.");
    setBusyProvider("publish");
    try {
      const isMenuItem = selectedProduct.startsWith("menu:");
      const isRoom = selectedProduct.startsWith("room:");
      const isService = selectedProduct.startsWith("service:");
      const sourceType = selectedProduct === "__site__" ? "site" : isMenuItem ? "menu_item" : isRoom ? "room" : isService ? "service" : "product";
      if (chosenAccount?.provider === "tiktok" && videoFile) {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) throw new Error("Session expirée. Reconnectez-vous.");
        const form = new FormData();
        form.set("action", "publish_video");
        form.set("tenantId", tenant.id);
        form.set("accountId", selectedAccount);
        form.set("caption", caption.trim());
        const sourceId = isMenuItem ? selectedProduct.slice(5) : isRoom || isService ? selectedProduct.slice(selectedProduct.indexOf(":") + 1) : selectedProduct === "__site__" ? "" : selectedProduct;
        form.set("sourceType", sourceType);
        form.set("sourceId", sourceId);
        form.set("privacyLevel", privacyLevel);
        form.set("consent", String(tiktokConsent)); form.set("allowComment", String(allowComment)); form.set("allowDuet", String(allowDuet)); form.set("allowStitch", String(allowStitch));
        form.set("commercialDisclosure", String(commercialDisclosure)); form.set("brandOrganicToggle", String(brandOrganicToggle)); form.set("brandContentToggle", String(brandContentToggle));
        form.set("video", videoFile, videoFile.name);
        const response = await fetch("/api/social", { method: "POST", headers: { Authorization: "Bearer " + accessToken }, body: form });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || result.error || "Publication vidéo impossible.");
        setVideoFile(null);
      } else {
      await apiRequest("POST", tenant.id, { action: "publish", accountId: selectedAccount, sourceType, ...(isMenuItem ? { menuItemId: selectedProduct.slice(5) } : isRoom || isService ? { recordId: selectedProduct.slice(selectedProduct.indexOf(":") + 1) } : selectedProduct !== "__site__" ? { productId: selectedProduct } : {}), caption: caption.trim() || undefined, ...(chosenAccount?.provider === "tiktok" ? { privacyLevel, consent: tiktokConsent, allowComment, allowDuet, allowStitch, commercialDisclosure, brandOrganicToggle, brandContentToggle } : {}) });
      }
      toast.success(chosenAccount?.provider === "tiktok" ? "Contenu transmis à TikTok. Le traitement peut prendre quelques minutes ; le statut sera actualisé dans l’historique." : "Publication envoyée à " + platformName(chosenAccount?.provider || "") + ".");
      setCaption("");
      setSelectedAccount("");
      setSelectedProduct("__site__");
      setPrivacyLevel("");
      setTiktokConsent(false);
      setAllowComment(false);
      setAllowDuet(false);
      setAllowStitch(false);
      setVideoFile(null);
      setVideoInfo(null);
      await queryClient.invalidateQueries({ queryKey: ["social-accounts", tenant.id] });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Publication impossible.";
      if (message.includes("url_ownership_unverified")) toast.error("TikTok exige la vérification du domaine eloogo.app dans les paramètres de l’application développeur avant de récupérer les photos/vidéos hébergées par ElooGo.");
      else if (message.includes("unaudited_client_can_only_post_to_private_accounts")) {
        toast.error("TikTok confirme que l’audit Direct Post d’ElooGo est encore requis. Les publications publiques sont bloquées par TikTok.");
        await queryClient.invalidateQueries({ queryKey: ["social-accounts", tenant.id] });
      }
      else if (message.includes("tiktok_privacy_level_not_allowed")) toast.error("Ce niveau de confidentialité n’est pas disponible pour ce compte TikTok.");
      else if (message.includes("product_image_required")) toast.error("Ajoutez une image publique au produit avant de publier sur Instagram ou TikTok.");
      else toast.error(message);
    } finally { setBusyProvider(null); }
  }

  if (!can("settings.manage")) return <Forbidden />;
  if (!socialEligible) return <div className="space-y-3"><PageHeader title="Réseaux sociaux" desc="Cette fonctionnalité n’est pas disponible pour ce secteur d’activité." /><p className="text-sm text-muted-foreground">Social Commerce est réservé aux secteurs Commerce, Mode & couture, Restaurant, Hôtel et à la promotion du site pour le BTP.</p></div>;

  return (
    <div className="space-y-6">
      <PageHeader title="Réseaux sociaux" desc="Connectez vos comptes, préparez vos contenus et suivez vos publications depuis un espace clair." />
      <nav aria-label="Navigation des réseaux sociaux" className="grid grid-cols-2 gap-2 rounded-2xl border bg-muted/25 p-2 sm:grid-cols-4">
        {([
          { id: "accounts", label: "Comptes", icon: Users, description: "Connexions" },
          { id: "publish", label: "Publier", icon: PenSquare, description: "Nouveau contenu" },
          { id: "history", label: "Historique", icon: History, description: "Suivi des posts" },
          ...( ["commerce", "fashion", "restaurant"].includes(tenant.sector) ? [{ id: "catalog", label: "Catalogue Meta", icon: Package, description: "Produits" }] : [] ),
        ] as const).map((tab) => {
          const Icon = tab.icon;
          const active = activeView === tab.id;
          return <button key={tab.id} type="button" aria-pressed={active} onClick={() => setActiveView(tab.id)} className={`flex min-h-14 min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${active ? "border-primary/40 bg-background text-primary shadow-sm" : "border-transparent bg-transparent text-muted-foreground hover:border-border hover:bg-background/80 hover:text-foreground"}`}>
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${active ? "bg-primary/10" : "bg-muted"}`}><Icon className="h-4 w-4" /></span>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{tab.label}</span><span className="block truncate text-[11px] opacity-75">{tab.description}</span></span>
          </button>;
        })}
      </nav>
        {(accountsQuery.data?.candidates?.length ?? 0) > 0 && <div id="meta-account-selection" tabIndex={-1} hidden={activeView !== "accounts"} className="mb-4 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Choisir les destinations Meta</h3><p className="mt-1 text-sm text-muted-foreground">Sélectionnez les comptes à associer à cet espace.</p></div><span className="rounded-full bg-background px-3 py-1 text-xs font-semibold">{accountsQuery.data?.candidates.length} détecté(s)</span></div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(accountsQuery.data?.candidates ?? []).map((candidate) => <label key={candidate.id} className="flex cursor-pointer items-center gap-3 rounded-xl border bg-background p-3">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={selectedCandidates.includes(candidate.id)} onChange={(event) => setSelectedCandidates((current) => event.target.checked ? [...current, candidate.id] : current.filter((id) => id !== candidate.id))} />
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted">{candidate.picture_url ? <img src={candidate.picture_url} alt="" className="h-full w-full object-cover" /> : candidate.provider === "facebook" ? <Facebook className="h-5 w-5" /> : <Instagram className="h-5 w-5" />}</span>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{candidate.account_name}</span><span className="block truncate text-xs text-muted-foreground">{candidate.account_type === "facebook_profile" ? "Profil personnel · lecture seule" : candidate.provider === "instagram" ? "Compte professionnel" : "Page Facebook"}{candidate.username ? " · @" + candidate.username : ""}{candidate.facebook_page_name ? " · Page " + candidate.facebook_page_name : ""}</span></span>
            </label>)}
          </div>
          <Button className="mt-3 w-full sm:w-auto" onClick={() => void confirmMetaSelection()} disabled={!selectedCandidates.length || busyProvider !== null}>{busyProvider === "meta-selection" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Connecter les destinations sélectionnées ({selectedCandidates.length})</Button>
        </div>}
      
      {["commerce", "fashion", "restaurant"].includes(tenant.sector) && <section hidden={activeView !== "catalog"} className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">Catalogue produits pour Meta</h2><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Flux catalogue structuré et actualisé depuis ElooGo : identifiant, titre, description, prix, disponibilité, lien direct et image réelle. Les articles sans image publique sont exclus.</p></div><Button variant="outline" onClick={() => void generateCatalogFeed()} disabled={busyProvider !== null}>{busyProvider === "catalog-feed" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Share2 className="mr-2 h-4 w-4" />}Générer le flux catalogue</Button></div>
        {catalogFeedUrl && <div className="mt-4 space-y-2 rounded-xl border bg-muted/30 p-3"><Label>URL sécurisée du flux catalogue</Label><div className="flex flex-col gap-2 sm:flex-row"><input readOnly value={catalogFeedUrl} className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-xs" /><Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(catalogFeedUrl); toast.success("URL copiée."); }}>Copier</Button></div><p className="text-xs text-muted-foreground">Dans Meta Commerce Manager : Catalogue, Sources de données, Flux de données, Ajouter un flux. Collez cette URL et choisissez une actualisation quotidienne.</p></div>}
      </section>}
      <section hidden={activeView !== "accounts"} className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Comptes connectés</h2>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void connect("facebook")} disabled={busyProvider !== null}>{busyProvider === "facebook" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Facebook className="mr-2 h-4 w-4" />}Facebook</Button>
            <Button size="sm" variant="outline" onClick={() => void connect("instagram")} disabled={busyProvider !== null}>{busyProvider === "instagram" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Instagram className="mr-2 h-4 w-4" />}Instagram</Button>
            <Button size="sm" variant="outline" onClick={() => void connect("tiktok")} disabled={busyProvider !== null}>{busyProvider === "tiktok" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Music2 className="mr-2 h-4 w-4" />}TikTok</Button>
            {search.tiktokSandbox === "1" && <Button size="sm" variant="outline" onClick={() => void connect("tiktok", "sandbox")} disabled={busyProvider !== null}>TikTok · Sandbox</Button>}
          </div>
        </div>
        {accountsQuery.isLoading && <p className="mt-4 text-sm text-muted-foreground">Chargement des comptes…</p>}
        {accountsQuery.isError && <p className="mt-4 text-sm text-destructive">Impossible de charger les connexions. Vérifiez la configuration du module et réessayez.</p>}
        <div className="mt-4 space-y-2">
          {accounts.map((account) => {
            const Icon = platformIcon(account.provider);
            return <div key={account.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-background p-3 sm:flex-row sm:items-center sm:p-4"><div className="flex min-w-0 items-center gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted">{account.picture_url ? <img src={account.picture_url} alt="" className="h-full w-full object-cover" /> : <Icon className="h-5 w-5" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{account.account_name}</p><p className="truncate text-xs text-muted-foreground">{platformName(account.provider)}{account.username ? " · @" + account.username : ""}{account.category ? " · " + account.category : ""}</p></div></div><div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 sm:ml-auto sm:border-0 sm:pt-0">{account.account_type === "facebook_profile" ? <span className="inline-flex items-center rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">Profil personnel · identification uniquement</span> : account.provider === "tiktok" ? <span className="inline-flex items-center rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">Publication avec confirmation requise</span> : <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={account.publish_enabled} disabled={busyProvider !== null || account.status !== "active"} onChange={(e) => void configureAccount(account, e.target.checked)} /><span className="font-medium">Synchronisation automatique</span></label>}<div className="flex items-center gap-2"><span className="inline-flex items-center gap-1 text-xs text-success"><CheckCircle2 className="h-3.5 w-3.5" />Connecté</span><Button size="sm" variant="ghost" disabled={busyProvider !== null} onClick={() => void disconnect(account)} aria-label="Déconnecter"><Trash2 className="h-4 w-4" /></Button></div></div></div>;
          })}
          {!accountsQuery.isLoading && accounts.length === 0 && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">Aucun compte connecté pour le moment.</p>}
        </div>
      </section>

      <section id="social-publish-section" hidden={activeView !== "publish"} className="scroll-mt-20 rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex items-center gap-2"><Send className="h-5 w-5 text-primary" /><h2 className="font-semibold">Publier sur les réseaux</h2></div>
        
        <div className="mt-4 grid gap-4">
            {chosenAccount?.provider === "tiktok" && tiktokAuditRequired && <div role="status" className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
              <div className="flex items-start gap-2"><span className="mt-0.5 text-amber-600">●</span><div className="min-w-0"><p className="font-semibold">Audit TikTok Direct Post requis</p><p className="mt-1 text-sm text-muted-foreground">ElooGo Social Commerce est bien en statut Live, mais TikTok n’a pas encore validé l’audit du Content Posting API. Jusqu’à cette validation, TikTok refuse les publications publiques. Ce blocage vient de TikTok et ne peut pas être levé par un changement de code dans ElooGo.</p><p className="mt-2 text-sm text-muted-foreground">Pour un test temporaire, le compte TikTok doit être privé et la visibilité « Moi uniquement » doit être proposée par TikTok. Les publications publiques seront disponibles après validation de l’audit.</p><a className="inline-flex min-h-9 items-center gap-1 font-semibold text-primary underline underline-offset-4" href="https://developers.tiktok.com/app/7706994680197744661/live" target="_blank" rel="noopener noreferrer">Ouvrir ElooGo Social Commerce dans TikTok Developer <ExternalLink className="h-3.5 w-3.5" /></a></div></div>
            </div>}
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
              <Label>{chosenAccount?.provider === "tiktok" ? "Titre et légende de la publication" : "Légende de la publication (facultatif)"}</Label>
              <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} maxLength={2200} placeholder="Présentez votre produit, ses avantages et invitez les clients à visiter votre boutique…" />
              <p className="text-right text-xs text-muted-foreground">{caption.length}/2200</p>
            </div>
            {chosenAccount?.provider === "tiktok" && <div className="space-y-2 rounded-xl border p-3">
              <Label htmlFor="tiktok-video-file">Ajouter une vidéo (facultatif)</Label>
              <input id="tiktok-video-file" type="file" accept="video/*,.mp4,.mov,.webm,.m4v,.3gp,.mkv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-2 file:text-primary-foreground" onChange={async (event) => {
                const file = event.target.files?.[0] || null;
                event.target.value = "";
                if (!file) { setVideoFile(null); setVideoInfo(null); return; }
                if (file.size < 1 || file.size > 256 * 1024 * 1024) { toast.error("Choisissez une vidéo de 256 Mo maximum."); return; }

                try {
                  setVideoFile(null);
                  setVideoInfo(null);
                  toast.info("Analyse et optimisation de la vidéo sur cet appareil…");
                  const prepared = await prepareVideoForElooGo(file);
                  if (prepared.file.type !== "video/mp4") {
                    throw new Error("Format vidéo non pris en charge. Utilisez MP4, MOV ou WebM.");
                  }
                  const maxDuration = chosenAccount.creator_info?.max_video_post_duration_sec ?? 600;
                  if (prepared.info.duration > maxDuration) throw new Error("Cette vidéo dépasse la durée maximale de " + maxDuration + " secondes autorisée par ce compte TikTok.");
                  setVideoFile(prepared.file);
                  setVideoInfo(prepared.info);
                  toast.success("Vidéo vérifiée et prête pour TikTok.");
                } catch (error) {
                  setVideoFile(null);
                  setVideoInfo(null);
                  toast.error(error instanceof Error ? error.message : "Impossible de préparer cette vidéo.");
                }
              }} />
              {videoPreviewUrl && <video src={videoPreviewUrl} controls playsInline preload="metadata" className="mt-2 max-h-72 w-full rounded-xl bg-black object-contain" aria-label="Aperçu de la vidéo à publier" />}
              {videoFile && videoInfo && <p className="text-xs text-muted-foreground">{videoFile.name} · {(videoFile.size / (1024 * 1024)).toFixed(1)} Mo · {videoInfo.width} × {videoInfo.height} px · {Math.round(videoInfo.duration)} s{videoInfo.converted ? " · convertie automatiquement" : ""}</p>}
              <p className="text-xs text-muted-foreground">Importez un MP4 déjà encodé en H.264/AAC (256 Mo maximum). ElooGo vérifie sa lecture et sa durée sur cet appareil ; aucune conversion externe ni aucun service payant ne sont requis.</p>
            </div>}
            {selectedProduct === "__site__" && <div className="rounded-xl border p-3"><p className="font-semibold">{tenant.name}</p><p className="mt-1 text-sm text-muted-foreground">Votre vitrine publique ElooGo</p><a className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" href={"/s/" + tenant.slug} target="_blank" rel="noreferrer">Découvrir le site <ExternalLink className="ml-2 h-3.5 w-3.5" /></a></div>}
            {chosenMenuItem && <div className="flex items-center gap-3 rounded-xl border p-3">{socialPreview(chosenMenuItem.image_url, chosenMenuItem.name, "h-16 w-16 rounded-lg object-cover shrink-0")}<div className="min-w-0"><p className="font-semibold">{chosenMenuItem.name}</p><p className="mt-1 text-sm text-muted-foreground">{chosenMenuItem.description || "Plat de votre carte"}</p><p className="mt-1 text-sm font-medium">{formatMoney(Number(chosenMenuItem.price), tenant.currency)}</p><a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug + "?menuItem=" + chosenMenuItem.id + "#menu-item-" + chosenMenuItem.id} target="_blank" rel="noreferrer">Commander maintenant <ExternalLink className="ml-1.5 h-3 w-3" /></a></div></div>}
            {chosenRoom && <div className="flex items-center gap-3 rounded-xl border p-3">{socialPreview(chosenRoom.data?.image || chosenRoom.data?.image_url, chosenRoom.title, "h-16 w-16 rounded-lg object-cover shrink-0")}<div className="min-w-0"><p className="font-semibold">{chosenRoom.title}</p><p className="text-sm text-muted-foreground">Chambre · réservation sur votre site</p>{chosenRoom.amount != null && <p className="mt-1 text-sm font-medium">{formatMoney(Number(chosenRoom.amount), tenant.currency)} / nuit</p>}<a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug + "?recordKind=room&recordId=" + chosenRoom.id + "#social-record-" + chosenRoom.id} target="_blank" rel="noreferrer">Réserver maintenant <ExternalLink className="ml-1.5 h-3 w-3" /></a></div></div>}
            {chosenService && <div className="flex items-center gap-3 rounded-xl border p-3">{socialPreview(chosenService.data?.image || chosenService.data?.image_url, chosenService.title, "h-16 w-16 rounded-lg object-cover shrink-0")}<div className="min-w-0"><p className="font-semibold">{chosenService.title}</p><p className="text-sm text-muted-foreground">{String(chosenService.data?.description || "Prestation de santé")}</p><a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug + "?recordKind=service&recordId=" + chosenService.id + "#social-record-" + chosenService.id} target="_blank" rel="noreferrer">Prendre rendez-vous <ExternalLink className="ml-1.5 h-3 w-3" /></a></div></div>}
            {chosenProduct && <div className="flex items-center gap-3 rounded-xl border p-3">
              {socialPreview(chosenProduct.data.image || chosenProduct.data.image_url, chosenProduct.title, "h-20 w-20 shrink-0 rounded-lg object-cover")}
              <div className="min-w-0"><p className="font-semibold">{chosenProduct.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{chosenProduct.data.description ? String(chosenProduct.data.description) : "Produit ElooGo"}</p>
              {chosenProduct.amount != null && <p className="mt-1 text-sm font-medium">{formatMoney(Number(chosenProduct.amount), tenant.currency)}</p>}
              <a className="mt-2 inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground" href={"/s/" + tenant.slug + "?product=" + chosenProduct.id} target="_blank" rel="noreferrer">Acheter maintenant <ExternalLink className="ml-1.5 h-3 w-3" /></a></div>
            </div>}
            {chosenAccount?.provider === "tiktok" && <div className="space-y-3 rounded-xl border p-3">
              <div><p className="text-sm font-semibold">Publication TikTok pour {chosenAccount.creator_info?.creator_nickname || chosenAccount.account_name}</p><p className="mt-1 text-xs text-muted-foreground">TikTok exige une validation explicite pour chaque contenu. Aucun réglage n’est activé par défaut.</p></div>
              <div className="space-y-1.5">
                <Label>Confidentialité de la publication</Label>
                <select className="h-11 w-full rounded-lg border bg-background px-3 text-sm" value={privacyLevel} onChange={(e) => setPrivacyLevel(e.target.value)} disabled={!chosenAccount.privacy_level_options?.length}>
                  <option value="">Choisir la visibilité…</option>
                  {(chosenAccount.privacy_level_options ?? []).map((option) => <option key={option} value={option} disabled={(tiktokAuditRequired && option !== "SELF_ONLY") || (brandContentToggle && ["SELF_ONLY", "FOLLOWER_OF_CREATOR"].includes(option))}>{option === "PUBLIC_TO_EVERYONE" ? "Public" : option === "MUTUAL_FOLLOW_FRIENDS" ? "Amis mutuels" : option === "FOLLOWER_OF_CREATOR" ? "Abonnés" : "Moi uniquement"}</option>)}
                </select>
                {!chosenAccount.privacy_level_options?.length && <p className="text-xs text-muted-foreground">Impossible de récupérer les options TikTok. Reconnectez le compte puis réessayez.</p>}
              </div>
              <div className="space-y-2 rounded-lg bg-muted/40 p-3">
                <label className="flex items-start gap-2 text-sm font-medium">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={commercialDisclosure} onChange={(event) => {
                    const enabled = event.target.checked;
                    setCommercialDisclosure(enabled);
                    if (!enabled) { setBrandOrganicToggle(false); setBrandContentToggle(false); }
                  }} />
                  <span>Ce contenu est commercial ou fait la promotion d’une marque, d’un produit ou d’un service</span>
                </label>
                {commercialDisclosure && <div className="space-y-2 pl-6">
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={brandOrganicToggle} onChange={(event) => setBrandOrganicToggle(event.target.checked)} />
                    <span>Votre marque — je fais la promotion de ma propre entreprise</span>
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={brandContentToggle} onChange={(event) => {
                      const enabled = event.target.checked;
                      setBrandContentToggle(enabled);
                      if (enabled && ["SELF_ONLY", "FOLLOWER_OF_CREATOR"].includes(privacyLevel)) setPrivacyLevel("");
                    }} />
                    <span>Contenu de marque — partenariat rémunéré avec une entreprise tierce</span>
                  </label>
                  {brandOrganicToggle && <p className="text-xs text-muted-foreground">Votre contenu sera identifié comme « Contenu promotionnel ».</p>}
                  {brandContentToggle && <p className="text-xs text-muted-foreground">Votre contenu sera identifié comme « Partenariat rémunéré ». La visibilité doit être « Public » ou « Amis mutuels » pour un partenariat de marque.</p>}
                  {!brandOrganicToggle && !brandContentToggle && <p className="text-xs text-destructive">Sélectionnez au moins une option pour continuer.</p>}
                </div>}
              </div>
              {chosenAccount.creator_info?.creator_can_post === false && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Ce compte TikTok ne peut pas publier pour le moment. Vous pourrez réessayer lorsque TikTok réautorisera la publication.</p>}
              <div className="space-y-2">
                <p className="text-sm font-medium">Autoriser les interactions</p>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={allowComment} disabled={Boolean(chosenAccount.creator_info?.comment_disabled)} onChange={(e) => setAllowComment(e.target.checked)} />Commentaires</label>
                {(videoFile || selectedMediaIsVideo) && <><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={allowDuet} disabled={Boolean(chosenAccount.creator_info?.duet_disabled)} onChange={(e) => setAllowDuet(e.target.checked)} />Duos</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={allowStitch} disabled={Boolean(chosenAccount.creator_info?.stitch_disabled)} onChange={(e) => setAllowStitch(e.target.checked)} />Collages (Stitch)</label></>}
              </div>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-primary" checked={tiktokConsent} onChange={(e) => setTiktokConsent(e.target.checked)} /><span>{brandContentToggle
                ? "En publiant, j’accepte la politique TikTok sur le contenu de marque et la confirmation d’utilisation de la musique. (By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation.)"
                : "En publiant, j’accepte la confirmation d’utilisation de la musique TikTok. (By posting, you agree to TikTok's Music Usage Confirmation.)"} Je confirme être autorisé à partager ce contenu et j’autorise son envoi au compte TikTok sélectionné.</span></label>
              <p className="text-xs text-muted-foreground">Après l’envoi, TikTok peut prendre quelques minutes pour traiter le contenu. La visibilité proposée ici respecte les options renvoyées en temps réel par TikTok.</p>
            </div>}
            <Button onClick={() => void publish()} disabled={!selectedAccount || !selectedProduct || busyProvider !== null || !chosenAccount || (selectedProduct !== "__site__" && !chosenProduct && !chosenMenuItem && !chosenRoom && !chosenService) || (chosenAccount.provider === "tiktok" && (!chosenAccount.privacy_level_options?.length || !privacyLevel || !tiktokConsent || chosenAccount.creator_info?.creator_can_post === false || (commercialDisclosure && !brandOrganicToggle && !brandContentToggle) || (selectedMediaIsVideo && !videoFile)))}>
              {busyProvider === "publish" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Publier maintenant
            </Button>
        </div>
      </section>

      

      <section hidden={activeView !== "history"} className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
        <h2 className="font-semibold">Historique des publications</h2>
        <div className="mt-3 space-y-2">
          {(accountsQuery.data?.publications ?? []).map((post) => <div key={post.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
            <span className="font-medium">{platformName(post.provider)}</span>
            <span className="text-muted-foreground">{post.error_code === "manual_consent_required" ? "Action requise dans TikTok" : post.status === "published" ? "Publié" : post.status === "publishing" ? "En cours de traitement" : post.status === "failed" ? "Échec" : "Brouillon"}</span>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{post.caption}</span>
            {post.external_post_url && <a href={post.external_post_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-muted"><ExternalLink className="h-3 w-3" />{post.provider === "tiktok" ? "Voir sur TikTok" : "Voir la publication"}</a>}
            {post.error_code === "manual_consent_required" && post.provider === "tiktok" && <div className="w-full rounded-lg bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">Cette publication n’a pas encore été envoyée. Finalisez-la dans le formulaire TikTok : confidentialité, consentement et envoi.</p>
              <Button size="sm" className="mt-2" onClick={() => continueTikTokPublication(post)}>
                <Send className="mr-2 h-3.5 w-3.5" />Finaliser et publier sur TikTok
              </Button>
            </div>}
            {post.error_code && post.error_code !== "manual_consent_required" && <span className="w-full text-xs text-destructive">{post.error_code}</span>}
          </div>)}
          {!accountsQuery.isLoading && (accountsQuery.data?.publications.length ?? 0) === 0 && <p className="text-sm text-muted-foreground">Aucune publication pour le moment.</p>}
        </div>
      </section>
    </div>
  );
}