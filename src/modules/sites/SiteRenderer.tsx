import { sendOrderConfirmation } from "@/lib/email.functions";
import { submitPublicRequest } from "@/lib/public-site.functions";
import { cancelPendingOrder, getAvailableOrderPaymentMethods, markOrderPaymentFailed, startOrderCheckout, verifyFedaPayReturn } from "@/lib/order-checkout.functions";
import { PaymentLogo, PaymentMethodBadge } from "@/components/payments/PaymentLogos";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ShoppingBag, Plus, Minus, Phone, Mail, MapPin, Clock, Instagram, Facebook, Star, X, LocateFixed, ChevronDown, ChevronLeft, ChevronRight, ArrowRight, Menu as MenuIcon, Home, LayoutGrid, CalendarCheck, MessageCircle, ChefHat, Bike, GraduationCap, ShieldCheck, Award, Stethoscope, BedDouble, HardHat, Package, Truck, Loader2, Search, ArrowUpDown } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { fontFamilyFor, onColor, sectionDefaultBody, type SiteContent, type Section } from "./templates";
import type { PublicSite } from "@/lib/public-site.functions";
import { getProductAvailability } from "@/modules/sites/product-availability";
import { filterCatalogProducts, productCategory as getCatalogProductCategory, relatedCatalogProducts, type CatalogProduct, type CatalogSort } from "@/modules/sites/product-catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PublicCustomerChatWidget } from "@/components/sites/PublicCustomerChatWidget";
import { safeExternalUrl } from "./safe-external-url";
import { CommerceProductCatalog } from "@/components/sites/CommerceProductCatalog";

type Cart = Record<string, number>;

const HOME_TYPES = ["about", "testimonials", "reviews"];

export function SiteRenderer({ site, content, table, page }: { site: PublicSite; content: SiteContent; table?: string; page?: string }) {
  const [cart, setCart] = useState<Cart>({});
  const cartKey = `cart-${site.tenant.slug}`;
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(cartKey);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      const allowed = new Set([...(site.items ?? []).map((item) => item.id), ...(site.records ?? []).filter((record) => record.kind === "product").map((record) => record.id)]);
      const safe = Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter(([id, qty]) => allowed.has(id) && typeof qty === "number" && Number.isInteger(qty) && qty > 0 && qty <= 99)) as Cart;
      setCart(safe);
    } catch { /* Ignore stale or malformed browser cart data. */ }
  }, [cartKey, site.items, site.records]);
  useEffect(() => { try { sessionStorage.setItem(cartKey, JSON.stringify(cart)); } catch { /* ignore */ } }, [cart, cartKey]);

  // Vérifier les retours de paiement côté serveur ; les paramètres d'URL ne prouvent jamais un paiement.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("order_id");
    const trackingToken = params.get("tracking_token");
    const provider = (params.get("provider") ?? "").toLowerCase();
    const transactionId = params.get("id");
    const providerStatus = (params.get("status") ?? "").toLowerCase();
    const explicitlyCancelled = params.get("payment_cancelled") === "1";
    const cancelled = explicitlyCancelled || ["canceled", "cancelled", "declined", "failed"].includes(providerStatus);
    const returnedFromProvider = Boolean(orderId && trackingToken);
    const isFedaPayReturn = provider === "fedapay" && returnedFromProvider;

    const cleanReturnParams = () => {
      const u = new URL(window.location.href);
      ["payment_cancelled", "provider", "order_id", "tracking_token", "id", "status"].forEach((key) => u.searchParams.delete(key));
      window.history.replaceState({}, document.title, u.pathname + (u.search ? u.search : ""));
    };
    const trackingUrl = () => "/track/" + encodeURIComponent(trackingToken!);

    // Certains retours FedaPay d'annulation n'incluent aucun ID de transaction.
    // Dans ce cas, annuler explicitement le paiement en attente au lieu de laisser
    // la commande apparaître comme "paiement en attente" indéfiniment.
    if (cancelled && returnedFromProvider && (provider !== "fedapay" || !transactionId)) {
      cleanReturnParams();
      void markOrderPaymentFailed({ data: { orderId: orderId!, trackingToken: trackingToken! } })
        .then(() => {
          window.location.replace(trackingUrl() + "?payment_interrupted=1");
        })
        .catch((error) => {
          console.error("Impossible de mettre à jour la tentative de paiement interrompue :", error);
          toast.error("Le paiement a été interrompu. Son statut sera vérifié dans le suivi de commande.");
          window.location.replace(trackingUrl());
        });
      return;
    }

    if (isFedaPayReturn && orderId && trackingToken) {
      cleanReturnParams();
      if (!transactionId) {
        toast.error("FedaPay n'a pas fourni l'identifiant de transaction. Le paiement reste à vérifier.");
        window.location.replace(trackingUrl() + "?payment_pending=1");
        return;
      }

      void verifyFedaPayReturn({
        data: { orderId, trackingToken, transactionId },
      })
        .then((result) => {
          if (result.paymentStatus === "cancelled" || result.providerStatus === "canceled" || result.providerStatus === "declined") {
            window.location.replace(trackingUrl());
          } else {
            // Le reçu et le suivi lisent le statut confirmé en base.
            window.location.replace(trackingUrl() + "?payment_pending=1");
          }
        })
        .catch((error) => {
          console.error("Impossible de vérifier le retour FedaPay :", error);
          toast.error("Impossible de confirmer le statut auprès de FedaPay. Le suivi affichera le statut réellement enregistré.");
          window.location.replace(trackingUrl() + "?payment_pending=1");
        });
    }
  }, []);

  const [open, setOpen] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [productCategory, setProductCategory] = useState("");
  const [productSort, setProductSort] = useState<CatalogSort>("featured");

  const { tenant } = site;
  const money = (n: number) => formatMoney(n, tenant.currency, tenant.locale);
  const onPrimary = onColor(content.theme.primary);
  const onAccent = onColor(content.theme.accent);
  const style = {
    "--site-primary": content.theme.primary,
    "--site-accent": content.theme.accent,
    "--site-on-primary": onPrimary,
    "--site-on-accent": onAccent,
    fontFamily: fontFamilyFor(content.theme.font),
  } as CSSProperties;
  const headingFont = content.theme.font === "serif" ? "font-display" : "font-sans font-bold tracking-tight";
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const add = (id: string, d = 1, max = 99) => setCart((c) => ({ ...c, [id]: Math.min(max, Math.max(0, (c[id] ?? 0) + d)) }));
  // Public content can outlive an older template version; always normalize section data before rendering.
  const sections = Array.isArray(content.sections) ? content.sections : [];
  const visible = sections.filter((s) => s.visible && !(s.type === "order" && sections.some((x) => x.type === "menu" && x.visible)));
  const base = `/s/${tenant.slug}`;
  const href = (id: string) => `${base}/${id}${table ? `?table=${encodeURIComponent(table)}` : ""}`;
  const pages = visible.filter((s) => s.type !== "about");
  const current = page ? visible.find((s) => s.id === page) : undefined;
  const mainId = tenant.sector === "restaurant" ? visible.find((x) => x.type === "menu" || x.type === "order")?.id : visible.find((x) => ["services", "rooms", "products"].includes(x.type))?.id;
  const requestId = visible.find((x) => x.type === "request" || x.type === "reservation")?.id;
  const [menuOpen, setMenuOpen] = useState(false);

  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const on = () => setScrolled(window.scrollY > 8); on(); window.addEventListener("scroll", on, { passive: true }); return () => window.removeEventListener("scroll", on); }, []);
  useEffect(() => { document.body.style.overflow = menuOpen ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [menuOpen]);
  const primaryNav = pages.slice(0, 4);
  const moreNav = pages.slice(4);
  const byType = (...types: string[]) => { for (const ty of types) { const f = visible.find((x) => x.type === ty); if (f) return f.id; } return undefined; };
  const ctaId = ["school", "clinic", "construction"].includes(tenant.sector) ? (byType("request", "reservation") ?? mainId)
    : tenant.sector === "commerce" ? (byType("products") ?? requestId)
    : tenant.sector === "restaurant" ? (byType("menu", "order") ?? requestId)
    : tenant.sector === "hotel" ? (byType("reservation", "request", "rooms"))
    : (mainId ?? requestId);
  // The primary action should target the intended workflow, even when a legacy section id changed.
  // Use the actual visible section ID. Legacy/custom IDs must not send visitors to a missing /request route.
  const ctaHref = ctaId
    ? href(ctaId)
    : tenant.sector === "school"
      ? `/portail/${tenant.slug}`
      : `${base}#contact`;
  const instagramUrl = safeExternalUrl(content.social.instagram);
  const facebookUrl = safeExternalUrl(content.social.facebook);
  const hl = HIGHLIGHTS[tenant.sector] ?? HIGHLIGHTS.commerce!;
  const featured = tenant.sector === "restaurant"
    ? site.items.slice(0, 3).map((i) => ({ id: i.id, title: i.name, text: i.description ?? "", image: i.image_url ?? undefined, price: Number(i.price) }))
    : (site.records ?? []).filter((r) => ["service", "room", "product"].includes(r.kind)).slice(0, 3).map((r) => ({ id: r.id, title: r.title, text: String(r.data.description ?? r.data.type ?? ""), image: r.data.image as string | undefined, price: r.amount != null ? Number(r.amount) : undefined }));
  const aboutImg = content.gallery[0] ?? content.hero.image;
  const navLink = (active: boolean) => `relative rounded-full px-3 py-2 text-sm transition ${active ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}`;

  return (
    <div style={style} className="min-h-screen overflow-x-clip bg-background text-foreground">
      {(content.contact.phone || content.contact.hours) && (
        <div className="hidden bg-site text-on-site md:block">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-1.5 text-xs">
            <div className="flex min-w-0 items-center gap-5">
              {content.contact.phone && <a href={`tel:${content.contact.phone}`} className="flex items-center gap-1.5 opacity-90 hover:opacity-100"><Phone className="h-3.5 w-3.5" />{content.contact.phone}</a>}
              {content.contact.hours && <span className="flex items-center gap-1.5 opacity-90"><Clock className="h-3.5 w-3.5" />{content.contact.hours}</span>}
              {content.contact.address && <span className="hidden min-w-0 items-center gap-1.5 truncate opacity-90 lg:flex"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{content.contact.address}</span></span>}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {instagramUrl && <a href={instagramUrl} target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram className="h-3.5 w-3.5" /></a>}
              {facebookUrl && <a href={facebookUrl} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook className="h-3.5 w-3.5" /></a>}
            </div>
          </div>
        </div>
      )}
      <header className={`sticky top-0 z-40 border-b transition-all duration-300 ${scrolled ? "bg-background/90 shadow-soft backdrop-blur-xl" : "bg-background"}`}>
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 sm:px-5 lg:grid-cols-[auto_minmax(0,1fr)_auto] md:h-[72px]">
          <a href={base} className="flex min-w-0 items-center gap-2.5">
            {content.brand.logoUrl ? <SiteImage src={content.brand.logoUrl} alt={content.brand.name} sizes="40px" className="h-9 w-9 shrink-0 rounded-xl object-cover md:h-10 md:w-10" priority /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-site text-on-site font-bold md:h-10 md:w-10">{content.brand.name.charAt(0)}</span>}
            <span className="min-w-0"><span className={`block truncate text-base leading-tight md:text-lg ${headingFont}`}>{content.brand.name}</span><span className="hidden truncate text-[11px] text-muted-foreground sm:block">{content.brand.tagline}</span></span>
          </a>
          <nav className="hidden items-center justify-center gap-1 lg:flex" aria-label="Pages du site">
            <a href={base} className={navLink(!page)}>Accueil{!page && <span className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-site" />}</a>
            {primaryNav.map((s) => <a key={s.id} href={href(s.id)} className={navLink(page === s.id)}>{s.title}{page === s.id && <span className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-site" />}</a>)}
            {moreNav.length > 0 && (
              <details className="group relative">
                <summary className={`${navLink(moreNav.some((s) => s.id === page))} flex cursor-pointer list-none items-center gap-1`}>Plus <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" /></summary>
                <div className="absolute right-0 top-full mt-2 w-56 rounded-2xl border bg-popover p-2 shadow-deep animate-in fade-in zoom-in-95">
                  {moreNav.map((s) => <a key={s.id} href={href(s.id)} className={`block rounded-xl px-3 py-2 text-sm hover:bg-muted ${page === s.id ? "font-semibold" : ""}`}>{s.title}</a>)}
                </div>
              </details>
            )}
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            {tenant.sector === "restaurant" && (
              <button onClick={() => setOpen(true)} className="relative grid h-10 w-10 place-items-center rounded-full border transition hover:bg-muted" aria-label="Panier">
                <ShoppingBag className="h-4 w-4" />{count > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-site px-1 text-[10px] font-bold text-on-site svg-pop">{count}</span>}
              </button>
            )}
            <a href={ctaHref} className="hidden rounded-full bg-site px-5 py-2.5 text-sm font-semibold text-on-site shadow-soft transition hover:opacity-90 sm:inline-flex">{content.hero.ctaLabel}</a>
            <button className="grid h-10 w-10 place-items-center rounded-full border lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Ouvrir le menu"><MenuIcon className="h-5 w-5" /></button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button className="absolute inset-0 bg-foreground/40 backdrop-blur-sm animate-in fade-in" onClick={() => setMenuOpen(false)} aria-label="Fermer" />
          <aside className="absolute right-0 top-0 flex h-full w-full max-w-sm flex-col bg-background shadow-deep animate-in slide-in-from-right duration-300">
            <div className="flex h-16 items-center justify-between border-b px-5"><span className={`truncate text-lg ${headingFont}`}>{content.brand.name}</span><button onClick={() => setMenuOpen(false)} className="grid h-10 w-10 place-items-center rounded-full border" aria-label="Fermer le menu"><X className="h-5 w-5" /></button></div>
            <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Menu mobile">
              {[{ id: "", title: "Accueil", to: base, active: !page }, ...pages.map((s) => ({ id: s.id, title: s.title, to: href(s.id), active: page === s.id }))].map((l, i) => (
                <a key={l.to} href={l.to} style={{ animationDelay: `${i * 40}ms` }} className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-lg animate-in fade-in slide-in-from-right-4 fill-mode-both ${l.active ? "bg-muted font-semibold" : ""}`}>{l.title}<ChevronRight className="h-4 w-4 text-muted-foreground" /></a>
              ))}
            </nav>
            <div className="space-y-3 border-t p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-sm">
              {content.contact.phone && <a href={`tel:${content.contact.phone}`} className="flex items-center gap-3"><Phone className="h-4 w-4 text-site" />{content.contact.phone}</a>}
              {content.contact.hours && <p className="flex items-center gap-3 text-muted-foreground"><Clock className="h-4 w-4 text-site" />{content.contact.hours}</p>}
              <a href={ctaHref} className="flex w-full justify-center rounded-full bg-site px-5 py-3 font-semibold text-on-site">{content.hero.ctaLabel}</a>
            </div>
          </aside>
        </div>
      )}

      {current ? (
        <section className="relative overflow-hidden bg-site">
          {content.hero.image && <SiteImage src={content.hero.image} alt="" sizes="100vw" priority className="absolute inset-0 h-full w-full object-cover opacity-25" />}
          <div className="bg-aurora" />
          <div className="relative mx-auto max-w-6xl px-5 py-12 md:py-20">
            <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-xs text-on-site opacity-80 sm:text-sm"><a href={base} className="hover:underline">Accueil</a><ChevronRight className="h-3.5 w-3.5" /><span className="truncate">{current.title}</span></nav>
            <h1 className={`mt-3 text-3xl text-on-site animate-rise sm:text-4xl md:text-6xl ${headingFont}`}>{current.title}</h1>
            {PAGE_INTRO[current.type] && <p className="mt-3 max-w-xl text-on-site opacity-85 animate-rise">{PAGE_INTRO[current.type]}</p>}
          </div>
        </section>
      ) : page ? (
        <div className="mx-auto max-w-6xl px-5 py-24 text-center"><h1 className="text-2xl font-semibold">Page introuvable</h1><a href={base} className="mt-4 inline-block underline">Retour à l'accueil</a></div>
      ) : <>
        <section id="top" className="relative overflow-hidden">
          {content.hero.image && <SiteImage src={content.hero.image} alt={content.brand.name} sizes="100vw" priority className="absolute inset-0 h-full w-full scale-105 object-cover animate-[float-y_14s_ease-in-out_infinite]" />}
          {!content.hero.image && <div className="bg-aurora" />}
          <div className={`relative ${content.hero.image ? "bg-gradient-to-r from-foreground/80 via-foreground/55 to-foreground/20" : "bg-site/90"}`}>
            <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_340px] lg:py-32">
              <div className="min-w-0">
                <p className="inline-flex max-w-full items-center gap-2 rounded-full border border-background/30 bg-background/10 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-background backdrop-blur animate-rise"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-site-accent" /><span className="truncate">{content.brand.tagline}</span></p>
                <h1 className={`mt-5 break-words text-4xl leading-[1.05] text-background animate-rise sm:text-5xl md:text-7xl ${headingFont}`}>{content.hero.title}</h1>
                <p className="mt-5 max-w-xl text-base text-background/85 animate-rise sm:text-lg">{content.hero.subtitle}</p>
                {table && <p style={{ backgroundColor: content.theme.accent, color: onAccent }} className="mt-4 inline-flex rounded-full px-3 py-1 text-sm font-semibold">Vous êtes à la table {table}</p>}
                <div className="mt-8 flex flex-col gap-3 animate-rise sm:flex-row">
                  <a href={ctaHref} style={{ backgroundColor: content.theme.accent, color: onAccent }} className="inline-flex items-center justify-center gap-2 rounded-full px-7 py-3.5 font-semibold shadow-deep transition hover:-translate-y-0.5 hover:opacity-95">{content.hero.ctaLabel}<ArrowRight className="h-4 w-4" /></a>
                  {visible.some((s) => s.type === "reservation") ? <a href={href("reservation")} className="inline-flex justify-center rounded-full border border-background/60 px-7 py-3.5 font-semibold text-background backdrop-blur transition hover:bg-background/10">Réserver une table</a>
                    : visible.some((s) => s.type === "contact") && <a href={href("contact")} className="inline-flex justify-center rounded-full border border-background/60 px-7 py-3.5 font-semibold text-background backdrop-blur transition hover:bg-background/10">Nous contacter</a>}
                </div>
              </div>
              <div className="hidden rounded-3xl border border-background/20 bg-background/10 p-6 text-background backdrop-blur-xl lg:block animate-float">
                <p className="text-xs uppercase tracking-widest opacity-70">Infos pratiques</p>
                <ul className="mt-4 space-y-4 text-sm">
                  {content.contact.hours && <li className="flex gap-3"><Clock className="h-5 w-5 shrink-0" />{content.contact.hours}</li>}
                  {content.contact.phone && <li className="flex gap-3"><Phone className="h-5 w-5 shrink-0" /><a href={`tel:${content.contact.phone}`}>{content.contact.phone}</a></li>}
                  {content.contact.address && <li className="flex gap-3"><MapPin className="h-5 w-5 shrink-0" />{content.contact.address}</li>}
                  {site.reviews.length > 0 && <li className="flex gap-3"><Star className="h-5 w-5 shrink-0 fill-current" />{(site.reviews.reduce((a, r) => a + r.rating, 0) / site.reviews.length).toFixed(1)} / 5 · {site.reviews.length} avis</li>}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b bg-card">
          <div className="mx-auto grid max-w-6xl gap-px overflow-hidden px-0 sm:grid-cols-3 sm:px-5">
            {hl.map((h, i) => (
              <Reveal key={h.title} delay={i * 90} className="flex gap-4 px-5 py-4 sm:px-4 sm:py-7">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-site text-on-site"><h.icon className="h-5 w-5" /></span>
                <div className="min-w-0"><p className="font-semibold">{h.title}</p><p className="mt-1 text-sm text-muted-foreground">{h.text}</p></div>
              </Reveal>
            ))}
          </div>
        </section>

        {visible.find((s) => s.type === "about") && (() => { const a = visible.find((s) => s.type === "about")!; return (
          <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:py-24 lg:grid-cols-2">
            <Reveal className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-site">{a.title}</p><h2 className={`mt-3 text-3xl md:text-5xl ${headingFont}`}>{content.brand.tagline}</h2><p className="mt-5 text-lg text-muted-foreground">{a.body}</p>
              {pages[0] && <a href={href(pages[0].id)} className="mt-6 inline-flex items-center gap-2 font-semibold text-site">Découvrir {pages[0].title.toLowerCase()}<ArrowRight className="h-4 w-4" /></a>}</Reveal>
            <Reveal delay={120} className="relative">
              {aboutImg ? <SiteImage src={aboutImg} alt="" sizes="(max-width: 768px) 100vw, 50vw" className="aspect-[4/3] w-full rounded-3xl object-cover shadow-deep" /> : <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-site shadow-deep"><div className="bg-aurora" /><span className={`absolute inset-0 grid place-items-center text-7xl text-on-site opacity-90 ${headingFont}`}>{content.brand.name.charAt(0)}</span></div>}
              <div className="absolute -bottom-5 left-5 rounded-2xl border bg-background px-5 py-3 shadow-deep"><p className="text-xs text-muted-foreground">{SECTOR_BADGE[tenant.sector] ?? "Depuis toujours"}</p><p className="font-semibold">{content.contact.address?.split(",").slice(-2).join(",").trim() || content.brand.name}</p></div>
            </Reveal>
          </section>); })()}

        {featured.length > 0 && (
          <section className="bg-muted/50"><div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
            <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-site">À la une</p><h2 className={`mt-2 text-3xl md:text-4xl ${headingFont}`}>{mainId ? visible.find((x) => x.id === mainId)?.title : "Notre sélection"}</h2></div>{mainId && <a href={href(mainId)} className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold">Tout voir<ArrowRight className="h-4 w-4" /></a>}</div>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{featured.map((it, i) => (
              <Reveal key={it.id} delay={i * 100} className="group overflow-hidden rounded-3xl border bg-card transition duration-500 hover:-translate-y-1 hover:shadow-deep">
                <div className="relative aspect-[4/3] overflow-hidden bg-site">{it.image ? <SiteImage src={it.image} alt={it.title} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" /> : <><div className="bg-aurora" /><span className={`absolute inset-0 grid place-items-center text-5xl text-on-site opacity-80 ${headingFont}`}>{it.title.charAt(0)}</span></>}</div>
                <div className="p-5"><div className="flex items-start justify-between gap-3"><p className="min-w-0 text-lg font-semibold">{it.title}</p>{it.price != null && <p className="shrink-0 font-semibold text-site">{money(it.price)}</p>}</div>{it.text && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{it.text}</p>}
                  {(tenant.sector === "restaurant" || tenant.sector === "commerce") && (() => {
                    const product = tenant.sector === "commerce" ? (site.records ?? []).find((record) => record.id === it.id && record.kind === "product") : null;
                    const availability = product ? getProductAvailability({ ...product.data, status: product.status ?? product.data.status }) : { available: true, quantity: 99, label: "Disponible" };
                    return <button type="button" disabled={!availability.available} onClick={() => {
                      if (!availability.available) return;
                      add(it.id, 1, availability.quantity ?? 99);
                      toast.success(tenant.sector === "commerce" ? `${it.title} ajouté au panier !` : "Ajouté au panier");
                      if (tenant.sector === "commerce") setOpen(true);
                    }} className="mt-4 inline-flex items-center gap-2 rounded-full bg-site px-4 py-2 text-sm font-semibold text-on-site transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-4 w-4" />{availability.available ? "Ajouter au panier" : "Indisponible"}</button>;
                  })()}</div>
              </Reveal>))}</div>
          </div></section>
        )}

        {visible.filter((s) => s.type !== "about" && HOME_TYPES.includes(s.type)).map((s) => <SectionView key={s.id} s={s} site={site} content={content} headingFont={headingFont} add={add} cart={cart} money={money} productSearch={productSearch} setProductSearch={setProductSearch} productCategory={productCategory} setProductCategory={setProductCategory} productSort={productSort} setProductSort={setProductSort} setSelectedProduct={setSelectedProduct} setOpen={setOpen} />)}

        {content.gallery.length > 0 && (
          <section className="mx-auto max-w-6xl px-5 py-16">
            <div className="mb-2"><p className="text-xs font-semibold uppercase tracking-widest text-site">En images</p><h2 className={`mt-2 text-3xl md:text-4xl ${headingFont}`}>Notre galerie</h2></div>
            <PaginatedGallery images={content.gallery} />
          </section>
        )}

        {pages.filter((s) => !HOME_TYPES.includes(s.type)).length > 0 && (
          <section className="mx-auto max-w-6xl px-5 py-16"><p className="text-xs font-semibold uppercase tracking-widest text-site">Explorer</p><h2 className={`mt-2 text-3xl ${headingFont}`}>Tout ce que nous proposons</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{pages.filter((s) => !HOME_TYPES.includes(s.type)).map((s, i) => (
              <Reveal key={s.id} delay={i * 70}><a href={href(s.id)} className="group flex h-full items-center justify-between gap-4 rounded-2xl border bg-card p-6 transition duration-300 hover:-translate-y-1 hover:border-site hover:shadow-soft"><div className="min-w-0"><p className={`text-xl ${headingFont}`}>{s.title}</p><p className="mt-1 text-sm text-muted-foreground">{PAGE_INTRO[s.type]?.split(".")[0] ?? "Découvrir"}</p></div><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted transition group-hover:bg-site group-hover:text-on-site"><ArrowRight className="h-4 w-4" /></span></a></Reveal>
            ))}</div></section>
        )}

        <section className="px-4 pb-16 sm:px-5"><div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-site px-6 py-12 text-on-site sm:px-12 md:py-16"><div className="bg-aurora" />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center"><div className="max-w-xl"><h2 className={`text-3xl md:text-4xl ${headingFont}`}>{CTA_TITLE[tenant.sector] ?? "Parlons de votre projet"}</h2><p className="mt-2 opacity-85">{content.hero.subtitle}</p></div>
            <a href={ctaHref} className="inline-flex shrink-0 items-center gap-2 rounded-full bg-background px-7 py-3.5 font-semibold text-foreground shadow-deep transition hover:-translate-y-0.5">{content.hero.ctaLabel}<ArrowRight className="h-4 w-4" /></a></div></div></section>
      </>}

      {current && [current].map((s) => <SectionView key={s.id} s={s} site={site} content={content} headingFont={headingFont} add={add} cart={cart} money={money} productSearch={productSearch} setProductSearch={setProductSearch} productCategory={productCategory} setProductCategory={setProductCategory} productSort={productSort} setProductSort={setProductSort} setSelectedProduct={setSelectedProduct} setOpen={setOpen} />)}

      <footer className="border-t bg-muted/60">
        <div className="mx-auto grid max-w-6xl grid-cols-3 gap-x-4 gap-y-10 px-4 py-12 sm:gap-x-8 sm:px-5 sm:py-14 lg:grid-cols-4 [&>div]:min-w-0 [&>div]:break-words">
          <div className="col-span-3 min-w-0 lg:col-span-1"><div className="flex items-center gap-2.5">{content.brand.logoUrl ? <SiteImage src={content.brand.logoUrl} alt="" sizes="36px" className="h-9 w-9 rounded-xl object-cover" priority /> : <span className="grid h-9 w-9 place-items-center rounded-xl bg-site font-bold text-on-site">{content.brand.name.charAt(0)}</span>}<span className={`truncate text-lg ${headingFont}`}>{content.brand.name}</span></div><p className="mt-3 text-sm text-muted-foreground">{content.brand.tagline}</p>
            <div className="mt-4 flex gap-2">{instagramUrl && <a href={instagramUrl} target="_blank" rel="noreferrer" aria-label="Instagram" className="grid h-9 w-9 place-items-center rounded-full border"><Instagram className="h-4 w-4" /></a>}{facebookUrl && <a href={facebookUrl} target="_blank" rel="noreferrer" aria-label="Facebook" className="grid h-9 w-9 place-items-center rounded-full border"><Facebook className="h-4 w-4" /></a>}{content.social.whatsapp && <a href={`https://wa.me/${content.social.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="grid h-9 w-9 place-items-center rounded-full border"><MessageCircle className="h-4 w-4" /></a>}</div></div>
          <div><p className="text-sm font-semibold">Pages</p><ul className="mt-3 space-y-2 text-sm text-muted-foreground"><li><a href={base} className="hover:text-foreground">Accueil</a></li>{pages.map((s) => <li key={s.id}><a href={href(s.id)} className="hover:text-foreground">{s.title}</a></li>)}</ul></div>
          <div className="min-w-0"><p className="text-sm font-semibold">Contact</p><ul className="mt-3 space-y-2 text-sm text-muted-foreground">{content.contact.phone && <li><a href={`tel:${content.contact.phone}`} className="hover:text-foreground">{content.contact.phone}</a></li>}{content.contact.email && <li className="break-all"><a href={`mailto:${content.contact.email}`} className="hover:text-foreground">{content.contact.email}</a></li>}{content.contact.address && <li>{content.contact.address}</li>}</ul></div>
          <div><p className="text-sm font-semibold">Horaires</p><p className="mt-3 text-sm text-muted-foreground">{content.contact.hours ?? "Sur rendez-vous"}</p><a href={ctaHref} className="mt-4 inline-flex rounded-full bg-site px-4 py-2 text-sm font-semibold text-on-site">{content.hero.ctaLabel}</a></div>
        </div>
        <div className="border-t"><div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-5 py-5 text-xs text-muted-foreground sm:flex-row"><p>{content.footer.text}</p>{tenant.sector === "school" && <a href={`/portail/${tenant.slug}`} className="font-medium text-foreground underline-offset-4 hover:underline">Espace parents & élèves</a>}{tenant.branding && <a href="/" className="hover:text-foreground">Propulsé par ElooGo</a>}</div></div>
      </footer>
      <div className="h-20 md:hidden" />
      <nav aria-label="Navigation du site" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {[
          { label: "Accueil", to: base, active: !page, icon: Home },
          ...(mainId ? [{ label: visible.find((x) => x.id === mainId)?.title ?? "Offre", to: href(mainId), active: page === mainId, icon: LayoutGrid }] : []),
          ...(requestId ? [{ label: visible.find((x) => x.id === requestId)?.title ?? "Demande", to: href(requestId), active: page === requestId, icon: CalendarCheck }] : []),
        ].slice(0, 3).map((l) => (
          <a key={l.to} href={l.to} className={`flex min-w-0 flex-col items-center justify-center gap-1 py-2.5 text-[11px] ${l.active ? "font-semibold text-site" : "text-muted-foreground"}`}>
            <l.icon className="h-5 w-5" /><span className="max-w-full truncate px-1">{l.label}</span>
          </a>
        ))}
        {count > 0
          ? <button onClick={() => setOpen(true)} className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold text-site"><ShoppingBag className="h-5 w-5" />Panier ({count})</button>
          : <button onClick={() => setMenuOpen(true)} className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] text-muted-foreground"><MenuIcon className="h-5 w-5" />Menu</button>}
      </nav>

      {selectedProduct && (
        <ProductQuickView
          key={selectedProduct.id}
          product={selectedProduct}
          products={(site.records ?? []).filter((record) => record.kind === "product") as CatalogProduct[]}
          onSelectProduct={(product) => setSelectedProduct(product)}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={(qty) => {
            const availability = getProductAvailability({ ...selectedProduct.data, status: selectedProduct.status ?? selectedProduct.data.status });
            if (!availability.available) return;
            add(selectedProduct.id, qty, availability.quantity ?? 99);
            toast.success(`${selectedProduct.title} ajouté au panier !`);
            setSelectedProduct(null);
            setOpen(true);
          }}
          money={money}
        />
      )}
      {open && <Checkout site={site} cart={cart} setCart={setCart} onClose={() => setOpen(false)} money={money} table={table} />}
      <PublicCustomerChatWidget slug={site.tenant.slug} />
    </div>
  );
}

function mediaVariantUrl(src: string, width: number, quality = 80): string {
  if (!src.startsWith("/api/public/media/")) return src;
  return `${src.split("?")[0]}?w=${width}&q=${quality}`;
}
function SiteImage({ src, alt, className, sizes = "100vw", priority = false }: { src?: string; alt: string; className?: string; sizes?: string; priority?: boolean }) {
  const [fallback, setFallback] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { setFallback(false); setHidden(false); }, [src]);
  if (!src || hidden) return <div className={`${className ?? ""} bg-muted`} role="img" aria-label={alt || "Image indisponible"} />;
  const managed = src.startsWith("/api/public/media/");
  const srcSet = managed && !fallback ? [480, 768, 1280].map((width) => `${mediaVariantUrl(src, width, width > 960 ? 78 : 74)} ${width}w`).join(", ") : undefined;
  // Logos need only a small rendition; hero images get a capped, compressed rendition while srcSet adapts to the viewport.
  const preferredWidth = priority ? (sizes === "100vw" ? 1280 : 480) : 960;
  return <img src={fallback ? src : mediaVariantUrl(src, preferredWidth, priority ? 78 : 74)} srcSet={srcSet} sizes={sizes} alt={alt} className={className} loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : "auto"} onError={() => { if (!fallback) setFallback(true); else setHidden(true); }} />;
}

function PaginatedGallery({ images }: { images: string[] }) {
  const [page, setPage] = useState(1);
  const perPage = 12;
  const pageCount = Math.max(1, Math.ceil(images.length / perPage));
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);
  if (!images.length) return null;
  const start = (page - 1) * perPage;
  const visibleImages = images.slice(start, start + perPage);
  return (
    <div className="mt-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {visibleImages.map((src, index) => (
          <div key={`${src}-${start + index}`} className="group aspect-square overflow-hidden rounded-2xl bg-muted">
            <SiteImage src={src} alt={`Photo ${start + index + 1}`} sizes="(max-width: 768px) 50vw, 25vw" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          </div>
        ))}
      </div>
      {pageCount > 1 && (
        <nav aria-label="Pagination de la galerie" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-3">
          <p className="text-xs text-muted-foreground">Photos {start + 1}–{Math.min(start + perPage, images.length)} sur {images.length}</p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="inline-flex items-center gap-1 rounded-full border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-4 w-4" /> Précédent</button>
            <span aria-live="polite" className="min-w-20 text-center text-xs font-medium">Page {page} / {pageCount}</span>
            <button type="button" disabled={page === pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} className="inline-flex items-center gap-1 rounded-full border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40">Suivant <ChevronRight className="h-4 w-4" /></button>
          </div>
        </nav>
      )}
    </div>
  );
}

function SectionIntro({ s, sector, headingFont }: { s: Section; sector: string; headingFont: string }) {
  const body = s.body !== undefined ? s.body : sectionDefaultBody(sector, s.type);
  if (s.image) return (
    <div className="relative mb-8 flex min-h-56 items-end overflow-hidden rounded-3xl bg-site sm:min-h-64">
      <SiteImage src={s.image} alt="" sizes="100vw" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/10" />
      <div className="relative z-10 max-w-4xl p-6 text-white sm:p-9">
        <h2 className={`text-3xl md:text-4xl ${headingFont}`}>{s.title}</h2>
        {body && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-white/90 sm:text-base">{body}</p>}
      </div>
    </div>
  );
  return (
    <div className="mb-6">
      <h2 className={`text-3xl md:text-4xl ${headingFont}`}>{s.title}</h2>
      {body && <p className="mt-3 max-w-3xl whitespace-pre-line text-base leading-relaxed text-muted-foreground md:text-lg">{body}</p>}
    </div>
  );
}

function Reveal({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [inView, setIn] = useState(false);
  useEffect(() => {
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setIn(true); io.disconnect(); } }, { threshold: 0.12 });
    io.observe(el); return () => io.disconnect();
  }, [el]);
  return <div ref={setEl} style={{ transitionDelay: `${delay}ms` }} className={`reveal ${inView ? "in" : ""} ${className}`}>{children}</div>;
}

const HIGHLIGHTS: Record<string, { icon: typeof Star; title: string; text: string }[]> = {
  restaurant: [{ icon: ChefHat, title: "Cuisine maison", text: "Des produits frais préparés chaque jour." }, { icon: Bike, title: "Livraison suivie", text: "Suivez votre livreur en direct jusqu'à votre porte." }, { icon: CalendarCheck, title: "Réservation facile", text: "Réservez votre table en quelques secondes." }],
  school: [{ icon: GraduationCap, title: "Équipe qualifiée", text: "Des enseignants engagés pour chaque élève." }, { icon: ShieldCheck, title: "Cadre sécurisé", text: "Un environnement bienveillant et encadré." }, { icon: Award, title: "Résultats suivis", text: "Notes et progrès partagés avec les familles." }],
  clinic: [{ icon: Stethoscope, title: "Praticiens expérimentés", text: "Une équipe médicale à votre écoute." }, { icon: CalendarCheck, title: "Rendez-vous en ligne", text: "Choisissez votre créneau sans attendre." }, { icon: ShieldCheck, title: "Confidentialité", text: "Vos données de santé sont protégées." }],
  hotel: [{ icon: BedDouble, title: "Chambres confortables", text: "Literie premium et équipements modernes." }, { icon: Clock, title: "Accueil 24 h/24", text: "Une équipe disponible à tout moment." }, { icon: MapPin, title: "Emplacement idéal", text: "Proche de tout, au calme." }],
  construction: [{ icon: HardHat, title: "Savoir-faire", text: "Des équipes qualifiées sur chaque chantier." }, { icon: Clock, title: "Délais tenus", text: "Planning clair et suivi transparent." }, { icon: Award, title: "Garantie qualité", text: "Des ouvrages solides et conformes." }],
  commerce: [{ icon: Package, title: "Produits sélectionnés", text: "La qualité au meilleur prix." }, { icon: Truck, title: "Livraison rapide", text: "Recevez vos achats sans attendre." }, { icon: ShieldCheck, title: "Achat en confiance", text: "Paiement simple et service client réactif." }],
};
const SECTOR_BADGE: Record<string, string> = { restaurant: "Votre table vous attend", school: "Établissement", clinic: "Centre de santé", hotel: "Votre séjour", construction: "Nos chantiers", commerce: "Votre boutique" };
const CTA_TITLE: Record<string, string> = { restaurant: "Une petite faim ? Commandez maintenant", school: "Inscrivez votre enfant dès aujourd'hui", clinic: "Prenez rendez-vous en quelques clics", hotel: "Réservez votre prochain séjour", construction: "Un projet ? Recevez votre devis", commerce: "Découvrez nos nouveautés" };
const PAGE_INTRO: Partial<Record<string, string>> = {
  menu: "Découvrez nos plats et commandez en ligne en quelques clics.", order: "Composez votre commande et choisissez livraison ou retrait.",
  reservation: "Réservez votre table, nous confirmons rapidement.", reviews: "Ce que nos clients disent de nous.", gallery: "Un aperçu en images.",
  contact: "Toutes nos coordonnées et nos horaires.", services: "Tout ce que nous faisons pour vous, en détail.", rooms: "Choisissez la chambre qui vous ressemble.",
  products: "Notre catalogue complet, mis à jour régulièrement.", faq: "Les réponses aux questions les plus posées.", testimonials: "Ils nous font confiance.",
  articles: "Nos dernières actualités.", request: "Remplissez le formulaire, nous vous répondons rapidement.",
};

function SectionView({ s, site, content, headingFont, add, cart, money, productSearch, setProductSearch, productCategory, setProductCategory, productSort, setProductSort, setSelectedProduct, setOpen }: { s: Section; site: PublicSite; content: SiteContent; headingFont: string; add: (id: string, d?: number, max?: number) => void; cart: Cart; money: (n: number) => string; productSearch: string; setProductSearch: React.Dispatch<React.SetStateAction<string>>; productCategory: string; setProductCategory: React.Dispatch<React.SetStateAction<string>>; productSort: CatalogSort; setProductSort: React.Dispatch<React.SetStateAction<CatalogSort>>; setSelectedProduct: React.Dispatch<React.SetStateAction<any | null>>; setOpen: React.Dispatch<React.SetStateAction<boolean>> }) {
  const wrap = "mx-auto max-w-6xl px-5 py-16";
  if (s.type === "about") return <section id={s.id} className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} /></section>;
  if (s.type === "menu" || s.type === "order") {
    return (
      <section id="menu" className="bg-muted/50"><div className={wrap}>
        <SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} />
        {[...site.categories, { id: null as unknown as string, name: "Autres" }].map((c) => {
          const items = site.items.filter((i) => i.category_id === c.id);
          if (!items.length) return null;
          return (
            <div key={c.id ?? "x"} className="mt-10">
              <h3 className="text-sm font-semibold uppercase tracking-widest text-site">{c.name}</h3>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {items.map((i) => (
                  <div key={i.id} className="flex gap-4 rounded-2xl border bg-card p-4">
                    {i.image_url && <SiteImage src={i.image_url} alt={i.name} sizes="80px" className="h-20 w-20 shrink-0 rounded-xl object-cover" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2"><p className="font-semibold">{i.name}</p><p className="shrink-0 font-semibold text-site">{money(Number(i.price))}</p></div>
                      {i.description && <p className="mt-1 text-sm text-muted-foreground">{i.description}</p>}
                      {i.allergens?.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Allergènes : {i.allergens.join(", ")}</p>}
                      <div className="mt-2 flex items-center justify-end gap-2">
                        {cart[i.id] ? <>
                          <button onClick={() => add(i.id, -1)} className="grid h-8 w-8 place-items-center rounded-full border" aria-label="Retirer"><Minus className="h-4 w-4" /></button>
                          <span className="w-5 text-center font-semibold">{cart[i.id]}</span>
                        </> : null}
                        <button onClick={() => add(i.id)} className="grid h-8 w-8 place-items-center rounded-full bg-site text-on-site" aria-label="Ajouter"><Plus className="h-4 w-4" /></button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div></section>
    );
  }
  if (s.type === "reservation") return <section id={s.id} className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} /><ReservationForm slug={site.tenant.slug} /></section>;
  if (s.type === "reviews") { const body = s.body !== undefined ? s.body : sectionDefaultBody(site.tenant.sector, s.type); return <section id={s.id} className="bg-muted/50"><div className={wrap}><h2 className={`text-3xl md:text-4xl ${headingFont}`}>{s.title}</h2>{body && <p className="mt-3 max-w-3xl whitespace-pre-line text-base leading-relaxed text-muted-foreground md:text-lg">{body}</p>}<Reviews site={site} /></div></section>; }
if (s.type === "gallery") return content.gallery.length ? <section id={s.id} className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} /><PaginatedGallery images={content.gallery} /></section> : null;
  if (s.type === "contact") return (
    <section id={s.id} className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} />
      <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
        {content.contact.phone && <a href={`tel:${content.contact.phone}`} className="flex items-center gap-3"><Phone className="h-5 w-5 text-site" />{content.contact.phone}</a>}
        {content.contact.email && <a href={`mailto:${content.contact.email}`} className="flex items-center gap-3"><Mail className="h-5 w-5 text-site" />{content.contact.email}</a>}
        {content.contact.address && <p className="flex items-center gap-3"><MapPin className="h-5 w-5 text-site" />{content.contact.address}</p>}
        {content.contact.hours && <p className="flex items-center gap-3"><Clock className="h-5 w-5 text-site" />{content.contact.hours}</p>}
      </div>
    </section>
  );
  const recs = (k: string) => (site.records ?? []).filter((r) => r.kind === k);
  if (s.type === "services" || s.type === "rooms" || s.type === "products") {
    const list = recs(s.type === "services" ? "service" : s.type === "rooms" ? "room" : "product");
    if (!list.length && !(s.body ?? sectionDefaultBody(site.tenant.sector, s.type)) && !s.image) return null;
    const isProduct = s.type === "products";
    const categories = isProduct ? [...new Set(list.map((product) => getCatalogProductCategory(product as CatalogProduct)))].sort((a, b) => a.localeCompare(b, "fr")) : [];
    const displayList = isProduct ? filterCatalogProducts(list as CatalogProduct[], { query: productSearch, category: productCategory, sort: productSort }) : list;
    return (
      <section id={s.id} className={wrap}>
        <SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} />
        {isProduct && list.length > 0 && <div className="mt-6 rounded-2xl border bg-card p-3 sm:p-4">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(180px,0.55fr)_minmax(180px,0.55fr)]">
            <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Rechercher un produit, une marque, une référence…" aria-label="Rechercher dans les produits" className="h-11 rounded-xl pl-9" /></label>
            <select aria-label="Filtrer par catégorie" value={productCategory} onChange={(event) => setProductCategory(event.target.value)} className="h-11 w-full rounded-xl border bg-background px-3 text-sm"><option value="">Toutes les catégories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select>
            <label className="relative block"><ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><select aria-label="Trier les produits" value={productSort} onChange={(event) => setProductSort(event.target.value as CatalogSort)} className="h-11 w-full appearance-none rounded-xl border bg-background pl-9 pr-3 text-sm"><option value="featured">Sélection recommandée</option><option value="price-asc">Prix : croissant</option><option value="price-desc">Prix : décroissant</option><option value="name-asc">Nom : A à Z</option></select></label>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground"><span>{displayList.length} produit{displayList.length > 1 ? "s" : ""} sur {list.length}</span>{(productSearch || productCategory || productSort !== "featured") && <button type="button" className="font-semibold text-site hover:underline" onClick={() => { setProductSearch(""); setProductCategory(""); setProductSort("featured"); }}>Effacer les filtres</button>}</div>
        </div>}
        {list.length ? (displayList.length ? <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {displayList.map((r) => {
            const availability = getProductAvailability({ ...r.data, status: r.status ?? r.data.status });
            const category = getCatalogProductCategory(r as CatalogProduct);
            const compareAt = Number(r.data.compare_at_price ?? 0);
            return <article key={r.id} className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-lg">
              <div className="relative overflow-hidden bg-muted">
                {r.data.image ? <button type="button" className="block w-full" onClick={() => isProduct && setSelectedProduct(r)} aria-label={`Voir le produit ${r.title}`}><SiteImage src={r.data.image} alt={r.title} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" className={`aspect-[5/4] max-h-56 w-full object-cover transition duration-500 ${isProduct ? "group-hover:scale-105" : ""}`} /></button> : <button type="button" disabled={!isProduct} onClick={() => setSelectedProduct(r)} className="flex aspect-[5/4] max-h-56 w-full items-center justify-center bg-muted text-muted-foreground disabled:cursor-default" aria-label={`Voir le produit ${r.title}`}><Package className="h-12 w-12 stroke-[1.5]" /></button>}
                {!isProduct && r.amount != null && <div className="absolute bottom-2.5 right-2.5 rounded-full border bg-background/90 px-3 py-1 text-xs font-bold text-foreground shadow-sm backdrop-blur-md">{money(Number(r.amount))}{s.type === "rooms" ? " / nuit" : ""}</div>}
                {isProduct && compareAt > Number(r.amount ?? r.data.price ?? 0) && <span className="absolute left-2.5 top-2.5 rounded-full bg-destructive px-2.5 py-1 text-[11px] font-bold text-destructive-foreground">Promotion</span>}
              </div>
              <div className="flex flex-1 flex-col justify-between p-3 sm:p-4"><div>
                {isProduct && <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-site">{category}</p>}
                <button type="button" onClick={() => isProduct && setSelectedProduct(r)} className={`block w-full text-left text-sm font-bold leading-snug text-foreground sm:text-base ${isProduct ? "transition hover:text-site" : "cursor-default"}`} disabled={!isProduct}><span className="line-clamp-2">{r.title}</span></button>
                {isProduct && <div className="mt-2 flex flex-wrap items-baseline gap-2"><span className="text-base font-extrabold text-site sm:text-lg">{money(Number(r.amount ?? r.data.price ?? 0))}</span>{compareAt > Number(r.amount ?? r.data.price ?? 0) && <span className="text-xs text-muted-foreground line-through">{money(compareAt)}</span>}</div>}
                {r.data.description && <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">{String(r.data.description)}</p>}
                {!isProduct && r.data.type && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{`${r.data.type}${r.data.capacity ? ` · ${r.data.capacity} pers.` : ""}`}</p>}
                {isProduct && r.data.brand && <p className="mt-1 text-[11px] text-muted-foreground">Marque : {String(r.data.brand)}</p>}
                {isProduct && <p className={`mt-2 text-xs font-semibold ${availability.available ? "text-emerald-700" : "text-amber-700"}`}>{availability.label}</p>}
                {isProduct && compareAt > Number(r.amount ?? r.data.price ?? 0) && <p className="mt-1 text-xs text-muted-foreground line-through">{money(compareAt)}</p>}
              </div>
              {isProduct ? <div className="mt-3 flex items-center gap-1.5 border-t pt-3 sm:gap-2">
                <Button variant="outline" size="sm" className="h-9 min-w-0 flex-1 rounded-lg px-2 text-[11px] font-medium sm:text-xs" onClick={() => setSelectedProduct(r)}>Détails</Button>
                <Button size="sm" className="h-9 min-w-0 flex-1 rounded-lg px-2 text-[11px] font-semibold text-on-site shadow-sm hover:opacity-90 sm:text-xs" disabled={!availability.available} onClick={() => { if (!availability.available) return; add(r.id, 1, availability.quantity ?? 99); toast.success(`${r.title} ajouté au panier !`); setOpen(true); }}><ShoppingBag className="mr-1 h-3.5 w-3.5" />{availability.available ? "Ajouter" : "Indisponible"}</Button>
              </div> : r.status && <p className="mt-3 text-xs font-medium text-muted-foreground">{r.status}</p>}
              </div>
            </article>;
          })}
        </div> : <div className="mt-5 rounded-2xl border border-dashed p-8 text-center"><Search className="mx-auto h-8 w-8 text-muted-foreground" /><p className="mt-3 font-semibold">Aucun produit ne correspond à votre recherche</p><p className="mt-1 text-sm text-muted-foreground">Essayez un autre mot-clé ou une autre catégorie.</p><Button variant="outline" className="mt-4 rounded-xl" onClick={() => { setProductSearch(""); setProductCategory(""); setProductSort("featured"); }}>Réinitialiser les filtres</Button></div>) : <div className="rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">Pour obtenir une proposition adaptée à vos besoins, contactez notre équipe ou utilisez le formulaire de demande de ce site.</div>}
      </section>
    );
  }
  if (s.type === "faq") { const list = recs("faq"); return list.length || (s.body ?? sectionDefaultBody(site.tenant.sector, s.type)) || s.image ? <section id={s.id} className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} />{list.length ? <div className="mt-6 divide-y border-y">{list.map((r) => <details key={r.id} className="py-4"><summary className="cursor-pointer font-medium">{r.title}</summary><p className="mt-2 text-muted-foreground">{r.data.answer}</p></details>)}</div> : <p className="text-sm text-muted-foreground">Pour une question spécifique, contactez notre équipe à partir des coordonnées de ce site.</p>}</section> : null; }
  if (s.type === "testimonials") { const list = recs("testimonial"); return list.length || (s.body ?? sectionDefaultBody(site.tenant.sector, s.type)) || s.image ? <section id={s.id} className="bg-muted/50"><div className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} />{list.length ? <div className="mt-6 grid gap-4 md:grid-cols-3">{list.map((r) => <figure key={r.id} className="rounded-2xl border bg-card p-6"><blockquote className="text-muted-foreground">« {r.data.quote} »</blockquote><figcaption className="mt-4 text-sm font-semibold">{r.title}{r.data.role && <span className="font-normal text-muted-foreground"> · {r.data.role}</span>}</figcaption></figure>)}</div> : <p className="text-sm text-muted-foreground">Les témoignages publiés apparaîtront ici après validation.</p>}</div></section> : null; }
  if (s.type === "articles") { const list = recs("article").filter((r) => r.status === "publié"); return list.length || (s.body ?? sectionDefaultBody(site.tenant.sector, s.type)) || s.image ? <section id={s.id} className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} />{list.length ? <div className="mt-6 grid gap-4 md:grid-cols-2">{list.map((r) => <article key={r.id} className="rounded-2xl border bg-card p-6"><h3 className="text-xl font-semibold">{r.title}</h3><p className="mt-2 whitespace-pre-line text-muted-foreground">{r.data.body}</p></article>)}</div> : <p className="text-sm text-muted-foreground">Les actualités et publications seront présentées ici lorsqu’elles seront ajoutées au back-office.</p>}</section> : null; }
  if (s.type === "request") {
    if (site.tenant.sector === "school") {
      return (
        <section id={s.id} className={wrap}>
          <SectionIntro s={{ ...s, title: s.title || "Inscriptions & Admissions en ligne" }} sector={site.tenant.sector} headingFont={headingFont} />
          <SchoolRegistrationForm
            slug={site.tenant.slug}
            schoolConfig={(content as SiteContent & { schoolConfig?: { cycles?: string[]; type?: string } }).schoolConfig}
          />
        </section>
      );
    }
    return <section id={s.id} className={wrap}><SectionIntro s={s} sector={site.tenant.sector} headingFont={headingFont} /><RequestForm slug={site.tenant.slug} sector={site.tenant.sector} rooms={(site.records ?? []).filter((record) => record.kind === "room").map((record) => ({ id: record.id, title: record.title, status: record.status, amount: record.amount }))} /></section>;
  }
  return null;
}


function SchoolRegistrationForm({
  slug,
  schoolConfig,
}: {
  slug: string;
  schoolConfig?: { cycles?: string[]; type?: string };
}) {
  const allCycles = [
    { id: "maternelle", label: "Maternelle", classes: ["Petite Section", "Moyenne Section", "Grande Section"] },
    { id: "primary", label: "Primaire", classes: ["CI", "CP", "CE1", "CE2", "CM1", "CM2"] },
    { id: "college", label: "Collège", classes: ["6ème", "5ème", "4ème", "3ème"] },
    { id: "lycee", label: "Lycée", classes: ["2nde Littéraire", "2nde Scientifique", "1ère A", "1ère C", "1ère D", "Terminale A", "Terminale C", "Terminale D"] },
    { id: "university", label: "Université / Supérieur", classes: ["Licence 1", "Licence 2", "Licence 3", "Master 1", "Master 2"] },
    { id: "pro", label: "Formation Professionnelle", classes: ["Certificat Professionnel", "CAP", "Brevet Professionnel", "Spécialisation"] },
  ];
  const configuredCycleIds = Array.isArray(schoolConfig?.cycles) && schoolConfig.cycles.length > 0
    ? schoolConfig.cycles
    : null;
  const configuredCycles = allCycles.filter((cycle) => !configuredCycleIds || configuredCycleIds.includes(cycle.id));
  const cycles = configuredCycles.length > 0 ? configuredCycles : allCycles;
  const [f, setF] = useState({
    cycle: cycles[0]?.id ?? "college",
    targetClass: cycles[0]?.classes[0] ?? "6ème",
    studentName: "",
    birthDate: "",
    gender: "M",
    parentName: "",
    parentPhone: "",
    parentEmail: "",
    address: "",
    previousSchool: "",
    notes: "",
  });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sent) successRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [sent]);

  const currentClasses = cycles.find((c) => c.id === f.cycle)?.classes || ["Générale"];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.studentName.trim().length < 2) return toast.error("Le nom et prénom de l'élève sont requis.");
    if (f.studentName.trim().length > 100) return toast.error("Le nom de l'élève ne doit pas dépasser 100 caractères.");
    if (f.parentName.trim().length < 2) return toast.error("Le nom du parent ou tuteur est requis.");
    if (f.parentName.trim().length > 100) return toast.error("Le nom du parent ou tuteur ne doit pas dépasser 100 caractères.");
    if (f.parentPhone.trim().length > 30 || f.parentPhone.replace(/\D/g, "").length < 6) return toast.error("Un numéro de téléphone valide (30 caractères maximum) est requis.");

    setBusy(true);
    try {
      const summary = `Demande d'inscription scolaire :
• Cycle : ${cycles.find((c) => c.id === f.cycle)?.label}
• Classe demandée : ${f.targetClass}
• Élève : ${f.studentName} (Né(e) le : ${f.birthDate || "Non renseigné"}, Sexe : ${f.gender})
• Parent / Tuteur : ${f.parentName}
• Téléphone : ${f.parentPhone}
• Email : ${f.parentEmail || "Non renseigné"}
• Adresse : ${f.address || "Non renseigné"}
• Établissement précédent : ${f.previousSchool || "Aucun"}
• Remarques : ${f.notes || "Aucune"}`;

      await submitPublicRequest({
        data: {
          slug,
          kind: "student",
          name: f.studentName.trim(),
          phone: f.parentPhone.trim(),
          email: f.parentEmail.trim(),
          message: summary.slice(0, 2000),
          date: null,
          details: {
            cycle: cycles.find((item) => item.id === f.cycle)?.label ?? f.cycle,
            targetClass: f.targetClass,
            birthDate: f.birthDate,
            gender: f.gender,
            parentName: f.parentName.trim(),
            address: f.address.trim(),
            previousSchool: f.previousSchool.trim(),
            notes: f.notes.trim(),
          },
        },
      });
      setSent(true);
    } catch (error) {
      console.error("Erreur d'envoi du dossier scolaire :", error);
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer le dossier. Vérifiez votre connexion et réessayez.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div ref={successRef} tabIndex={-1} role="status" aria-live="polite" className="mt-8 scroll-mt-24 rounded-3xl border border-primary/20 bg-primary/5 p-4 text-center shadow-sm sm:mx-auto sm:max-w-2xl sm:p-8">
        <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
          <GraduationCap className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-bold text-foreground">Dossier de pré-inscription transmis !</h3>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          Le dossier d'inscription pour <strong>{f.studentName}</strong> en classe de <strong>{f.targetClass}</strong> a été enregistré avec succès par l'administration.
        </p>
        <p className="mt-4 text-xs text-muted-foreground">
          Un responsable pédagogique prendra contact avec <strong>{f.parentName}</strong> au <strong>{f.parentPhone}</strong> pour la confirmation de l'admission et le règlement de la scolarité.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 max-w-3xl mx-auto rounded-3xl border bg-card p-6 sm:p-8 shadow-soft space-y-6">
      <div className="border-b pb-4">
        <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-primary" />
          Formulaire officiel de pré-inscription
        </h3>
        <p className="text-xs text-muted-foreground mt-1">
          Complétez les informations requises pour inscrire votre enfant ou vous inscrire pour la rentrée académique.
        </p>
      </div>

      {/* Choix du Cycle et de la classe */}
      <div className="space-y-3">
        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">1. Niveau d'études</Label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {cycles.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setF((p) => ({ ...p, cycle: c.id, targetClass: c.classes[0] }))}
              className={`rounded-xl border p-3 text-left transition ${f.cycle === c.id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-border"}`}
            >
              <p className="font-bold text-xs text-foreground">{c.label}</p>
            </button>
          ))}
        </div>

        <div className="mt-3">
          <Label className="text-xs">Classe souhaitée</Label>
          <select
            value={f.targetClass}
            onChange={(e) => setF((p) => ({ ...p, targetClass: e.target.value }))}
            className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm focus:ring-2 focus:ring-primary focus:outline-none"
          >
            {currentClasses.map((cl) => (
              <option key={cl} value={cl}>{cl}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Informations élève */}
      <div className="space-y-3 border-t pt-4">
        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">2. Informations sur l'élève</Label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Nom et prénom complets de l'élève *</Label>
            <Input required value={f.studentName} onChange={(e) => setF((p) => ({ ...p, studentName: e.target.value }))} placeholder="Ex: Jean Kossi" className="rounded-xl h-10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Date de naissance</Label>
            <Input type="date" value={f.birthDate} onChange={(e) => setF((p) => ({ ...p, birthDate: e.target.value }))} className="rounded-xl h-10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Sexe</Label>
            <select value={f.gender} onChange={(e) => setF((p) => ({ ...p, gender: e.target.value }))} className="h-10 w-full rounded-xl border bg-background px-3 text-sm">
              <option value="M">Masculin (Garçon)</option>
              <option value="F">Féminin (Fille)</option>
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Établissement ou école de provenance</Label>
            <Input value={f.previousSchool} onChange={(e) => setF((p) => ({ ...p, previousSchool: e.target.value }))} placeholder="Ex: Collège Sainte-Rita" className="rounded-xl h-10" />
          </div>
        </div>
      </div>

      {/* Informations Parents / Tuteur */}
      <div className="space-y-3 border-t pt-4">
        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">3. Coordonnées du Parent ou Tuteur légal</Label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Nom complet du parent / tuteur *</Label>
            <Input required value={f.parentName} onChange={(e) => setF((p) => ({ ...p, parentName: e.target.value }))} placeholder="Ex: Monsieur Pierre Kossi" className="rounded-xl h-10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Téléphone joignable (WhatsApp recommandé) *</Label>
            <Input required type="tel" value={f.parentPhone} onChange={(e) => setF((p) => ({ ...p, parentPhone: e.target.value }))} placeholder="+229 97 00 00 00" className="rounded-xl h-10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Adresse Email (pour recevoir les notifications)</Label>
            <Input type="email" value={f.parentEmail} onChange={(e) => setF((p) => ({ ...p, parentEmail: e.target.value }))} placeholder="parent@exemple.com" className="rounded-xl h-10" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Adresse géographique / Ville de résidence</Label>
            <Input value={f.address} onChange={(e) => setF((p) => ({ ...p, address: e.target.value }))} placeholder="Ex: Quartier Haie Vive, Cotonou" className="rounded-xl h-10" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Remarques particulières ou besoins spécifiques</Label>
            <Textarea value={f.notes} onChange={(e) => setF((p) => ({ ...p, notes: e.target.value }))} placeholder="Allergies, régime particulier, transport scolaire souhaité..." className="rounded-xl" />
          </div>
        </div>
      </div>

      <div className="border-t pt-4 flex items-center justify-end">
        <Button type="submit" disabled={busy} className="h-11 px-8 rounded-full font-bold shadow-md bg-site text-on-site hover:opacity-90">
          {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <GraduationCap className="w-4 h-4 mr-2" />}
          Soumettre le dossier d'inscription
        </Button>
      </div>
    </form>
  );
}


function RequestForm({
  slug,
  sector,
  rooms = [],
}: {
  slug: string;
  sector: string;
  rooms?: { id: string; title: string; status: string | null; amount: number | null }[];
}) {
  const kind = sector === "clinic" ? "appointment" : sector === "hotel" ? "booking" : "lead";
  const withDate = kind !== "lead";
  const availableRooms = rooms.filter((room) => {
    const status = (room.status ?? "").trim().toLowerCase();
    return !status || ["disponible", "available"].includes(status);
  });
  const [f, setF] = useState({
    name: "",
    phone: "",
    email: "",
    message: "",
    date: "",
    room: "",
    nights: "1",
    doctor: "",
    durationMinutes: "30",
  });
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sent) successRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [sent]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2 || f.phone.replace(/\D/g, "").length < 6) {
      return toast.error("Nom et téléphone obligatoires.");
    }
    if (withDate && !f.date) return toast.error("Veuillez choisir une date.");
    const requestedDate = f.date ? new Date(f.date) : null;
    if (requestedDate && Number.isNaN(requestedDate.getTime())) return toast.error("La date choisie est invalide.");
    if (requestedDate && requestedDate.getTime() < Date.now()) return toast.error("La date choisie doit être dans le futur.");
    if (kind === "booking") {
      const nights = Number(f.nights);
      if (!Number.isInteger(nights) || nights < 1 || nights > 365) {
        return toast.error("Le nombre de nuits doit être compris entre 1 et 365.");
      }
      if (f.room && !availableRooms.some((room) => room.title === f.room)) {
        return toast.error("Cette chambre n'est plus proposée. Actualisez la page et réessayez.");
      }
    }

    setBusy(true);
    try {
      await submitPublicRequest({
        data: {
          slug,
          kind,
          name: f.name.trim(),
          phone: f.phone.trim(),
          email: f.email.trim(),
          message: f.message.trim(),
          date: requestedDate?.toISOString() ?? null,
          ...(kind === "booking"
            ? { details: { room: f.room, nights: f.nights } }
            : kind === "appointment"
              ? { details: { doctor: f.doctor.trim(), durationMinutes: f.durationMinutes } }
              : {}),
        },
      });
      setSent(true);
    } catch (error) {
      console.error("Erreur envoi de demande publique :", error);
      toast.error(error instanceof Error ? error.message : "Impossible d'envoyer la demande. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div ref={successRef} tabIndex={-1} role="status" aria-live="polite" className="mt-6 scroll-mt-24 rounded-2xl border bg-card p-4 sm:p-6">
        <p className="font-semibold">Merci ! Votre demande a bien été envoyée.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {kind === "booking"
            ? "La réservation reste en attente jusqu'à la confirmation de l'établissement."
            : kind === "appointment"
              ? "Le rendez-vous sera confirmé par l'équipe médicale."
              : "L'établissement vous recontactera rapidement."}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-6 grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>Nom complet *</Label>
        <Input required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Téléphone *</Label>
        <Input required type="tel" maxLength={30} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Email</Label>
        <Input type="email" maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </div>
      {withDate && (
        <div className="space-y-1.5">
          <Label>{kind === "booking" ? "Date et heure d'arrivée" : "Date et heure souhaitées"}</Label>
          <Input required type="datetime-local" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </div>
      )}
      {kind === "booking" && (
        <>
          <div className="space-y-1.5">
            <Label>Chambre souhaitée</Label>
            <select
              value={f.room}
              onChange={(e) => setF({ ...f, room: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">À attribuer par l'établissement</option>
              {availableRooms.map((room) => (
                <option key={room.id} value={room.title}>
                  {room.title}{room.amount != null ? ` — ${Number(room.amount).toLocaleString("fr-FR")} / nuit` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Nombre de nuits *</Label>
            <Input required type="number" min={1} max={365} step={1} value={f.nights} onChange={(e) => setF({ ...f, nights: e.target.value })} />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            La disponibilité et le tarif final seront confirmés par l'établissement avant validation du séjour.
          </p>
        </>
      )}
      {kind === "appointment" && (
        <>
          <div className="space-y-1.5">
            <Label>Praticien souhaité (facultatif)</Label>
            <Input maxLength={100} value={f.doctor} onChange={(e) => setF({ ...f, doctor: e.target.value })} placeholder="Nom du médecin ou spécialiste" />
          </div>
          <div className="space-y-1.5">
            <Label>Durée souhaitée</Label>
            <select
              value={f.durationMinutes}
              onChange={(e) => setF({ ...f, durationMinutes: e.target.value })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
              <option value="45">45 minutes</option>
              <option value="60">1 heure</option>
              <option value="90">1 h 30</option>
              <option value="120">2 heures</option>
            </select>
          </div>
        </>
      )}
      <div className="space-y-1.5 sm:col-span-2">
        <Label>{kind === "booking" ? "Demandes particulières" : kind === "appointment" ? "Motif de consultation" : "Message"}</Label>
        <Textarea maxLength={2000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
      </div>
      <Button type="submit" disabled={busy} className="bg-site text-on-site sm:col-span-2 sm:w-fit">
        {busy ? "Envoi…" : kind === "booking" ? "Demander cette réservation" : kind === "appointment" ? "Demander un rendez-vous" : "Envoyer la demande"}
      </Button>
    </form>
  );
}

function ReservationForm({ slug }: { slug: string }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", party: 2, date: "", notes: "" });
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const successRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ok) successRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [ok]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2 || f.phone.replace(/\D/g, "").length < 6) return toast.error("Nom et téléphone valides obligatoires.");
    if (!f.date) return toast.error("Veuillez choisir la date et l'heure de réservation.");
    const startsAt = new Date(f.date);
    if (Number.isNaN(startsAt.getTime())) return toast.error("La date choisie est invalide.");
    if (startsAt.getTime() < Date.now()) return toast.error("La réservation doit être prévue dans le futur.");

    setBusy(true);
    try {
      const { data, error } = await db.rpc("create_reservation", {
        p_slug: slug,
        p_name: f.name.trim(),
        p_phone: f.phone.trim(),
        p_email: f.email.trim(),
        p_party: f.party,
        p_starts: startsAt.toISOString(),
        p_notes: f.notes.trim(),
      });
      if (error) return toast.error(friendlyError(error));
      if (data && typeof data === "object" && "error" in data) {
        const reason = String((data as { error: string }).error);
        if (reason === "rate_limited") return toast.error("Trop de demandes depuis ce numéro. Réessayez dans 15 minutes.");
        if (reason === "full") return toast.error("Ce créneau est complet. Choisissez une autre heure.");
        return toast.error("Impossible de confirmer ce créneau. Veuillez réessayer.");
      }
      setOk(true);
    } catch (error) {
      console.error("Erreur création réservation publique :", error);
      toast.error(error instanceof Error ? error.message : "Impossible d'enregistrer la réservation. Réessayez.");
    } finally {
      setBusy(false);
    }
  }
  if (ok) return <div ref={successRef} tabIndex={-1} role="status" aria-live="polite" className="mt-6 scroll-mt-24 rounded-xl border bg-card p-4 sm:p-6">Merci ! Votre demande de réservation est enregistrée. Le restaurant vous confirmera rapidement.</div>;
  return (
    <form onSubmit={submit} className="mt-6 grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="space-y-1.5"><Label htmlFor="reservation-name">Nom complet *</Label><Input id="reservation-name" required maxLength={100} autoComplete="name" placeholder="Votre nom" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="space-y-1.5"><Label htmlFor="reservation-phone">Téléphone *</Label><Input id="reservation-phone" required maxLength={30} autoComplete="tel" placeholder="+229…" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      <div className="space-y-1.5"><Label htmlFor="reservation-email">Email (optionnel)</Label><Input id="reservation-email" type="email" maxLength={200} autoComplete="email" placeholder="vous@exemple.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
      <div className="space-y-1.5"><Label htmlFor="reservation-party">Nombre de personnes *</Label><Input id="reservation-party" required type="number" min={1} max={50} value={f.party} onChange={(e) => setF({ ...f, party: Number(e.target.value) })} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="reservation-date">Date et heure souhaitées *</Label><Input id="reservation-date" required type="datetime-local" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="reservation-notes">Précisions (anniversaire, allergies…)</Label><Textarea id="reservation-notes" maxLength={1000} placeholder="Vos demandes particulières" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
      <button type="submit" disabled={busy} className="rounded-full bg-site px-6 py-3 font-semibold text-on-site sm:col-span-2">{busy ? "Envoi…" : "Réserver"}</button>
    </form>
  );
}

function Reviews({ site }: { site: PublicSite }) {
  const [f, setF] = useState({ author: "", rating: 5, comment: "" });
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await db.rpc("submit_review", { p_slug: site.tenant.slug, p_author: f.author, p_rating: f.rating, p_comment: f.comment });
    if (error) return toast.error(friendlyError(error));
    setSent(true);
  }
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-3">
      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
        {site.reviews.length === 0 && <p className="text-muted-foreground">Soyez le premier à laisser un avis.</p>}
        {site.reviews.map((r, i) => (
          <figure key={i} className="rounded-2xl border bg-card p-5">
            <div className="flex text-site">{Array.from({ length: r.rating }).map((_, k) => <Star key={k} className="h-4 w-4 fill-current" />)}</div>
            <blockquote className="mt-2 text-sm">{r.comment}</blockquote>
            <figcaption className="mt-3 text-xs font-semibold text-muted-foreground">{r.author}</figcaption>
          </figure>
        ))}
      </div>
      {sent ? <p className="rounded-2xl border bg-card p-5 text-sm">Merci pour votre avis ! Il sera publié après validation.</p> : (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border bg-card p-5">
          <p className="font-semibold">Laisser un avis</p>
          <Input required placeholder="Votre prénom" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />
          <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} onClick={() => setF({ ...f, rating: n })} aria-label={`${n} étoiles`}><Star className={`h-6 w-6 text-site ${n <= f.rating ? "fill-current" : ""}`} /></button>)}</div>
          <Textarea placeholder="Votre expérience" value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} />
          <button className="w-full rounded-full bg-site px-4 py-2 font-semibold text-on-site">Envoyer</button>
        </form>
      )}
    </div>
  );
}

function Checkout({
  site,
  cart,
  setCart,
  onClose,
  money,
  table,
}: {
  site: PublicSite;
  cart: Cart;
  setCart: (c: Cart | ((prev: Cart) => Cart)) => void;
  onClose: () => void;
  money: (n: number) => string;
  table?: string;
}) {
  const { tenant } = site;
  const navigate = useNavigate();

  const types = useMemo(
    () =>
      [
        table ? "dine_in" : null,
        tenant.accepts_delivery ? "delivery" : null,
        tenant.accepts_takeaway ? "takeaway" : null,
      ].filter(Boolean) as ("dine_in" | "delivery" | "takeaway")[],
    [table, tenant, site.zones]
  );

  const [type, setType] = useState<"dine_in" | "delivery" | "takeaway">(types[0] ?? "takeaway");
  const [f, setF] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    notes: "",
    promo: "",
    zone: site.zones[0]?.id ?? "",
  });
  const [loc, setLoc] = useState<[number, number] | null>(null);
  const [busy, setBusy] = useState(false);

  // Ne proposer que les méthodes configurées par l'établissement ET disponibles côté serveur.
  const getAvailableMethods = useServerFn(getAvailableOrderPaymentMethods);
  const [serverMethods, setServerMethods] = useState<string[] | null>(null);
  const [serverPaymentDetails, setServerPaymentDetails] = useState<{
    mobileMoney: { operator: string; phone: string; holder: string } | null;
    bank: { name: string; account: string; holder: string } | null;
  } | null>(null);
  const [methodsLoading, setMethodsLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    setMethodsLoading(true);
    setServerMethods(null);
    setServerPaymentDetails(null);
    void getAvailableMethods({ data: { slug: tenant.slug } })
      .then((result) => {
        if (!alive) return;
        setServerMethods(result.methods);
        setServerPaymentDetails(result.paymentDetails ?? null);
      })
      .catch(() => { if (alive) setServerMethods([]); })
      .finally(() => { if (alive) setMethodsLoading(false); });
    return () => { alive = false; };
  }, [tenant.slug]);
  const rawMethods = Array.isArray(tenant.payment_methods) ? tenant.payment_methods : [];
  const activeMethods = (serverMethods ?? []).filter((m) => rawMethods.includes(m));
  const activeMethodsKey = activeMethods.join("|");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "mobile_money" | "card" | "transfer">(
    (activeMethods[0] as "cash" | "mobile_money" | "card" | "transfer" | undefined) ?? "cash"
  );
  useEffect(() => {
    const methods = activeMethodsKey ? activeMethodsKey.split("|") : [];
    if (!methods.includes(paymentMethod)) {
      setPaymentMethod((methods[0] as "cash" | "mobile_money" | "card" | "transfer" | undefined) ?? "cash");
    }
  }, [activeMethodsKey, paymentMethod]);

  // Catalogue unifié : Plats Restaurant (site.items) + Produits Boutique (records kind='product')
  const allCatalogItems = useMemo(() => {
    const list: { id: string; name: string; price: number; image?: string }[] = [];
    (site.items ?? []).forEach((i) =>
      list.push({ id: i.id, name: i.name, price: Number(i.price), image: i.image_url ?? undefined })
    );
    (site.records ?? [])
      .filter((r) => r.kind === "product")
      .forEach((r) =>
        list.push({
          id: r.id,
          name: r.title,
          price: Number(r.amount ?? r.data.price ?? 0),
          image: (r.data.image as string) ?? undefined,
        })
      );
    return list;
  }, [site.items, site.records]);

  const lines = allCatalogItems.filter((i) => (cart[i.id] ?? 0) > 0);
  const sub = lines.reduce((acc, i) => acc + i.price * (cart[i.id] ?? 0), 0);
  const zone = site.zones.find((z) => z.id === f.zone);
  const fee = type === "delivery" ? Number(zone?.fee ?? 0) : 0;
  const deliveryFeeUnconfigured = type === "delivery" && site.zones.length === 0;
  const checkoutNotes = [f.notes.trim(), deliveryFeeUnconfigured ? "Frais de livraison à confirmer par l'établissement avant expédition." : ""].filter(Boolean).join("\n");
  const total = sub + fee;

  // Géolocalisation haute précision & reverse geocoding
  const [locating, setLocating] = useState(false);

  function locate() {
    if (!navigator.geolocation) {
      return toast.error("Votre appareil ou navigateur ne permet pas la localisation.");
    }
    setLocating(true);

    const applyCoords = async (coords: { latitude: number; longitude: number }) => {
      const lat = coords.latitude;
      const lng = coords.longitude;
      setLoc([lat, lng]);

      // 1. Nominatim
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=fr`
        );
        if (res.ok) {
          const data = (await res.json()) as any;
          const a = data.address || {};
          const parts = [
            a.amenity || a.shop || a.building,
            a.road || a.street || a.pedestrian,
            a.neighbourhood || a.suburb || a.quarter,
            a.city || a.town || a.village,
          ].filter(Boolean);
          const clean = parts.length > 0 ? parts.join(", ") : data.display_name;
          if (clean) {
            setF((v) => ({ ...v, address: clean }));
            toast.success("Position GPS et adresse détectées !");
            setLocating(false);
            return;
          }
        }
      } catch {}

      // 2. Fallback BigDataCloud
      try {
        const res2 = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=fr`
        );
        if (res2.ok) {
          const data2 = (await res2.json()) as any;
          const parts2 = [
            data2.locality,
            data2.city || data2.principalSubdivision,
            data2.countryName,
          ].filter(Boolean);
          if (parts2.length > 0) {
            setF((v) => ({ ...v, address: parts2.join(", ") }));
            toast.success("Position GPS détectée !");
            setLocating(false);
            return;
          }
        }
      } catch {}

      toast.success("Position GPS enregistrée !");
      setLocating(false);
    };

    navigator.geolocation.getCurrentPosition(
      (p) => applyCoords(p.coords),
      (err) => {
        if (err.code === 2 || err.code === 3) {
          navigator.geolocation.getCurrentPosition(
            (p) => applyCoords(p.coords),
            () => {
              setLocating(false);
              toast.error("Signal GPS introuvable. Veuillez renseigner votre adresse manuellement.");
            },
            { enableHighAccuracy: false, timeout: 8000 }
          );
        } else {
          setLocating(false);
          toast.error("Veuillez autoriser la localisation dans les réglages de votre appareil.");
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  const step = !lines.length ? 0 : !(f.name && f.phone) ? 1 : type === "delivery" && !f.address ? 2 : 3;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!lines.length) return toast.error("Votre panier est vide.");
    if (!activeMethods.length || !activeMethods.includes(paymentMethod)) {
      return toast.error("Aucun moyen de paiement valide n'est activé par cet établissement. Veuillez le contacter.");
    }
    if (type === "delivery" && !f.address.trim()) {
      return toast.error("Veuillez renseigner votre adresse de livraison.");
    }
    if (type === "delivery" && zone && Number(zone.min_order ?? 0) > sub) {
      return toast.error(`Commande minimum pour cette zone : ${money(Number(zone.min_order))}`);
    }

    setBusy(true);
    try {
      const payloadItems = lines.map((i) => ({ item_id: i.id, qty: cart[i.id] ?? 1 }));
      const res = await startOrderCheckout({
        data: {
          slug: tenant.slug,
          type,
          name: f.name.trim(),
          phone: f.phone.trim(),
          email: f.email?.trim() || undefined,
          address: type === "delivery" ? f.address.trim() : undefined,
          lat: loc ? loc[0] : undefined,
          lng: loc ? loc[1] : undefined,
          zone: type === "delivery" ? f.zone || undefined : undefined,
          table: type === "dine_in" ? table || undefined : undefined,
          notes: checkoutNotes || undefined,
          items: payloadItems,
          promo: f.promo.trim() || undefined,
          paymentMethod,
        },
      });

      if (res.status === "ok") {
        setCart({});
        onClose();
        toast.success("Commande validée avec succès !");
        navigate({ to: `/track/${res.token}` });
      } else if (res.status === "redirect" && res.url) {
        window.location.href = res.url;
      }
    } catch (err: any) {
      console.error("Order checkout error:", err);
      toast.error(err.message || "Impossible de démarrer la commande.");
    } finally {
      setBusy(false);
    }
  }

  const label: Record<string, string> = {
    dine_in: "Sur place",
    delivery: "Livraison",
    takeaway: "À emporter / Retrait",
  };

  return (
    <div className="fixed inset-0 z-50">
      <button className="absolute inset-0 bg-foreground/40 backdrop-blur-sm" onClick={onClose} aria-label="Fermer" />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b p-4">
          <p className="text-lg font-bold">Votre commande ({lines.length})</p>
          <button onClick={onClose} className="p-1 rounded-full hover:bg-muted" aria-label="Fermer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <ol className="flex items-center gap-2 border-b px-4 py-3 text-[11px]">
          {["Panier", "Coordonnées", "Adresse", "Paiement"].map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition-all duration-500 ${
                  i <= step ? "scale-110 border-site bg-site text-on-site" : "text-muted-foreground"
                }`}
              >
                {i + 1}
              </span>
              <span className={`hidden truncate sm:inline ${i <= step ? "font-semibold" : "text-muted-foreground"}`}>
                {s}
              </span>
              {i < 3 && (
                <span className="h-0.5 flex-1 overflow-hidden rounded bg-muted">
                  <span
                    className="block h-full bg-site transition-all duration-700"
                    style={{ width: i < step ? "100%" : "0%" }}
                  />
                </span>
              )}
            </li>
          ))}
        </ol>

        <form onSubmit={submit} className="flex-1 space-y-4 overflow-y-auto p-4">
          {lines.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">Votre panier est actuellement vide.</p>
          ) : (
            <>
              {/* Liste des articles avec contrôle quantité */}
              <div className="space-y-2 border-b pb-3">
                {lines.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-3 text-sm py-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground truncate">{i.name}</p>
                      <p className="text-xs text-muted-foreground">{money(i.price)} l'unité</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCart((c) => ({ ...c, [i.id]: Math.max(0, (c[i.id] ?? 0) - 1) }))}
                        className="w-7 h-7 rounded-lg border bg-muted/50 flex items-center justify-center hover:bg-muted"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center font-bold text-xs">{cart[i.id]}</span>
                      <button
                        type="button"
                        onClick={() => setCart((c) => ({ ...c, [i.id]: (c[i.id] ?? 0) + 1 }))}
                        className="w-7 h-7 rounded-lg border bg-muted/50 flex items-center justify-center hover:bg-muted"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="w-20 text-right font-bold text-xs">{money(i.price * (cart[i.id] ?? 0))}</span>
                  </div>
                ))}
              </div>

              {/* Mode de réception */}
              <div className="flex gap-2">
                {types.map((t) => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => setType(t)}
                    className={`flex-1 rounded-xl border py-2.5 text-xs font-semibold transition ${
                      type === t ? "border-site bg-site text-on-site shadow-sm" : "bg-card text-muted-foreground"
                    }`}
                  >
                    {label[t]}
                  </button>
                ))}
              </div>

              {/* Coordonnées */}
              <div className="space-y-2">
                <div className="space-y-1">
                  <Label className="text-xs">Nom complet *</Label>
                  <Input
                    required
                    value={f.name}
                    onChange={(e) => setF({ ...f, name: e.target.value })}
                    placeholder="Votre nom"
                    className="h-9 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Numéro de téléphone *</Label>
                  <Input
                    required
                    type="tel"
                    value={f.phone}
                    onChange={(e) => setF({ ...f, phone: e.target.value })}
                    placeholder="Ex: +229 97 00 00 00"
                    className="h-9 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Adresse e-mail (reçu & suivi)</Label>
                  <Input
                    type="email"
                    value={f.email}
                    onChange={(e) => setF({ ...f, email: e.target.value })}
                    placeholder="client@domaine.com"
                    className="h-9 text-xs rounded-lg"
                  />
                </div>
              </div>

              {/* Adresse de livraison */}
              {type === "delivery" && (
                <div className="space-y-2 bg-muted/40 p-3 rounded-xl border">
                  {site.zones.length > 0 && (
                    <div className="space-y-1">
                      <Label className="text-xs">Zone de livraison</Label>
                      <select
                        className="h-9 w-full rounded-lg border bg-background px-2 text-xs"
                        value={f.zone}
                        onChange={(e) => setF({ ...f, zone: e.target.value })}
                      >
                        {site.zones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} · {money(Number(z.fee))} {z.min_order ? `(min ${money(Number(z.min_order))})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full h-9 text-xs rounded-lg"
                    onClick={locate}
                    disabled={locating}
                  >
                    <LocateFixed className={`mr-2 h-3.5 w-3.5 ${locating ? "animate-spin" : ""}`} />
                    {locating
                      ? "Localisation..."
                      : loc
                      ? "Position GPS partagée (Actualiser)"
                      : "Partager ma position GPS"}
                  </Button>

                  {deliveryFeeUnconfigured && (
                    <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-muted-foreground">
                      Les tarifs de livraison ne sont pas encore définis pour cette boutique. Le total affiché couvre les articles ; l'établissement confirmera les frais de livraison avant l'expédition.
                    </p>
                  )}
                  <div className="space-y-1">
                    <Label className="text-xs">Précisions de livraison *</Label>
                    <Input
                      required
                      placeholder="Quartier, rue, numéro de maison, repère"
                      value={f.address}
                      onChange={(e) => setF({ ...f, address: e.target.value })}
                      className="h-9 text-xs rounded-lg bg-background"
                    />
                  </div>
                </div>
              )}

              {/* Sélection du mode de paiement */}
              <div className="space-y-2 pt-1">
                <Label className="text-xs font-semibold text-foreground">Mode de règlement</Label>
                {methodsLoading ? (
                  <p className="rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground">Vérification des moyens de paiement sécurisés…</p>
                ) : activeMethods.length === 0 ? (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground">
                    Aucun moyen de paiement configuré et disponible actuellement. Veuillez contacter l'établissement avant de passer commande.
                  </p>
                ) : (
                <div className="grid grid-cols-1 gap-2">
                  {activeMethods.map((m) => (
                    <label
                      key={m}
                      className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition ${
                        paymentMethod === m ? "border-site bg-site/5 ring-1 ring-site" : "bg-card hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={paymentMethod === m}
                          onChange={() => setPaymentMethod(m as any)}
                          className="h-4 w-4 text-site"
                        />
                        <span className="font-semibold text-foreground">
                          {m === "cash"
                            ? type === "delivery"
                              ? "Espèces à la livraison"
                              : "Espèces au comptoir"
                            : m === "mobile_money"
                            ? serverPaymentDetails?.mobileMoney ? "Mobile Money direct (transfert manuel)" : "Mobile Money en ligne (MTN, Moov, Wave, Orange)"
                            : m === "card"
                            ? "Carte bancaire (Visa / Mastercard)"
                            : "Virement bancaire direct"}
                        </span>
                      </div>
                      <PaymentMethodBadge method={m} />
                    </label>
                  ))}
                </div>
                )}
                {paymentMethod === "mobile_money" && serverPaymentDetails?.mobileMoney && (
                  <div className="rounded-xl border border-site/30 bg-site/5 p-3 text-xs leading-relaxed">
                    <p className="font-semibold">Paiement Mobile Money direct</p>
                    {serverPaymentDetails.mobileMoney.operator && <p>Opérateur : {serverPaymentDetails.mobileMoney.operator}</p>}
                    <p>Numéro : <strong>{serverPaymentDetails.mobileMoney.phone}</strong></p>
                    {serverPaymentDetails.mobileMoney.holder && <p>Titulaire : <strong>{serverPaymentDetails.mobileMoney.holder}</strong></p>}
                    <p className="mt-1 text-muted-foreground">Effectuez le transfert puis conservez la référence. L'établissement confirmera le paiement.</p>
                  </div>
                )}
                {paymentMethod === "transfer" && serverPaymentDetails?.bank && (
                  <div className="rounded-xl border border-site/30 bg-site/5 p-3 text-xs leading-relaxed">
                    <p className="font-semibold">Coordonnées bancaires</p>
                    {serverPaymentDetails.bank.name && <p>Banque : {serverPaymentDetails.bank.name}</p>}
                    <p>Compte / IBAN : <strong className="break-all">{serverPaymentDetails.bank.account}</strong></p>
                    {serverPaymentDetails.bank.holder && <p>Titulaire : <strong>{serverPaymentDetails.bank.holder}</strong></p>}
                    <p className="mt-1 text-muted-foreground">L'établissement confirmera la réception du virement.</p>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Instructions ou remarques (optionnel)</Label>
                <Textarea
                  value={f.notes}
                  onChange={(e) => setF({ ...f, notes: e.target.value })}
                  placeholder={site.tenant.sector === "commerce" ? "Ex. Couleur, taille ou référence souhaitée…" : site.tenant.sector === "restaurant" ? "Ex. Sans piment, allergie alimentaire ou cuisson souhaitée…" : "Ex. Instructions particulières pour votre commande…"}
                  className="text-xs rounded-lg resize-none h-16"
                />
              </div>

              {/* Récapitulatif montants */}
              <div className="space-y-1.5 border-t pt-3 text-xs">
                <div className="flex justify-between text-muted-foreground">
                  <span>Sous-total articles</span>
                  <span>{money(sub)}</span>
                </div>
                {fee > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Frais de livraison ({zone?.name})</span>
                    <span>{money(fee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-extrabold text-foreground pt-1 border-t">
                  <span>Total à régler</span>
                  <span className="text-site">{money(total)}</span>
                </div>
              </div>

              <Button
                type="submit"
                disabled={busy || methodsLoading || activeMethods.length === 0}
                className="w-full h-11 rounded-xl bg-site text-on-site font-bold text-xs shadow-md hover:opacity-90"
              >
                {busy ? "Traitement..." : paymentMethod === "cash" ? "Confirmer la commande" : "Payer en ligne & Valider"}
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </>
          )}
        </form>
      </aside>
    </div>
  );
}

// Modal Quick View Produit
function ProductQuickView({
  product, products, onClose, onAddToCart, onSelectProduct, money,
}: {
  product: CatalogProduct; products: CatalogProduct[]; onClose: () => void;
  onAddToCart: (qty: number) => void; onSelectProduct: (product: CatalogProduct) => void; money: (n: number) => string;
}) {
  const [qty, setQty] = useState(1);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  if (!product) return null;
  const availability = getProductAvailability({ ...product.data, status: product.status ?? product.data.status });
  const maxQuantity = availability.quantity ?? 99;
  const price = Number(product.amount ?? product.data.price ?? 0);
  const compareAt = Number(product.data.compare_at_price ?? 0);
  const related = relatedCatalogProducts(products, product.id, 4);
  const details: [string, unknown][] = [
    ["Marque", product.data.brand], ["Référence", product.data.sku], ["Code-barres", product.data.barcode],
    ["Unité", product.data.unit], ["Poids / dimensions", product.data.weight], ["Origine", product.data.origin], ["Garantie", product.data.warranty],
  ].filter((entry) => entry[1] != null && String(entry[1]).trim()) as [string, unknown][];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:p-5" role="presentation">
      <button className="absolute inset-0 bg-foreground/55 backdrop-blur-sm" onClick={onClose} aria-label="Fermer les détails du produit" />
      <section role="dialog" aria-modal="true" aria-labelledby="product-detail-title" className="relative z-10 flex max-h-[min(78dvh,720px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl sm:max-h-[88dvh] sm:rounded-3xl">
        <header className="flex items-center justify-between gap-4 border-b px-4 py-4 sm:px-6"><div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-widest text-site">{getCatalogProductCategory(product)}</p><h2 id="product-detail-title" className="truncate text-lg font-bold sm:text-xl">{product.title}</h2></div><button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-muted" aria-label="Fermer"><X className="h-5 w-5" /></button></header>
        <div className="overflow-y-auto">
          <div className="grid gap-6 p-4 sm:p-6 md:grid-cols-2">
            <div className="overflow-hidden rounded-2xl bg-muted">{product.data.image ? <SiteImage src={product.data.image} alt={product.title} sizes="(max-width: 768px) 100vw, 50vw" className="aspect-square w-full object-contain" /> : <div className="grid aspect-square place-items-center text-muted-foreground"><Package className="h-16 w-16" /></div>}</div>
            <div className="flex flex-col"><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Fiche produit</p><h3 className="mt-2 text-2xl font-extrabold leading-tight">{product.title}</h3>
              <div className="mt-4 flex flex-wrap items-center gap-3"><span className="text-2xl font-extrabold text-site">{money(price)}</span>{compareAt > price && <span className="text-sm text-muted-foreground line-through">{money(compareAt)}</span>}<span className={`rounded-full border px-3 py-1 text-xs font-semibold ${availability.available ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{availability.label}</span></div>
              {product.data.description && <p className="mt-4 whitespace-pre-line text-sm leading-7 text-muted-foreground">{String(product.data.description)}</p>}
              {details.length > 0 && <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-y py-4">{details.map(([label, value]) => <div key={label}><dt className="text-[11px] text-muted-foreground">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium">{String(value)}</dd></div>)}</dl>}
              {product.data.shipping_note && <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm"><p className="font-semibold">Livraison</p><p className="mt-1 text-muted-foreground">{String(product.data.shipping_note)}</p></div>}
              {product.data.return_policy && <div className="mt-3 rounded-xl bg-muted/60 p-3 text-sm"><p className="font-semibold">Retours & échanges</p><p className="mt-1 text-muted-foreground">{String(product.data.return_policy)}</p></div>}
              <div className="mt-auto flex flex-wrap items-center gap-3 pt-6"><div className="flex items-center rounded-xl border"><button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} className="grid h-10 w-10 place-items-center rounded-l-xl hover:bg-muted disabled:opacity-40" aria-label="Diminuer la quantité"><Minus className="h-4 w-4" /></button><span className="min-w-10 text-center text-sm font-bold">{qty}</span><button type="button" onClick={() => setQty((q) => Math.min(maxQuantity, q + 1))} disabled={!availability.available || qty >= maxQuantity} className="grid h-10 w-10 place-items-center rounded-r-xl hover:bg-muted disabled:opacity-40" aria-label="Augmenter la quantité"><Plus className="h-4 w-4" /></button></div><Button disabled={!availability.available} onClick={() => onAddToCart(Math.min(qty, maxQuantity))} className="h-11 flex-1 rounded-xl bg-site font-semibold text-on-site"><ShoppingBag className="mr-2 h-4 w-4" />{availability.available ? "Ajouter au panier" : "Indisponible"}</Button></div>
              <p className="mt-3 text-xs text-muted-foreground">Le stock et le prix définitifs sont revérifiés côté serveur au moment de la commande.</p>
            </div>
          </div>
          {related.length > 0 && <section className="border-t bg-muted/30 px-4 py-5 sm:px-6"><div className="flex items-end justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-widest text-site">À découvrir aussi</p><h3 className="mt-1 text-lg font-bold">Produits similaires</h3></div><span className="text-xs text-muted-foreground">{related.length} article{related.length > 1 ? "s" : ""}</span></div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{related.map((item) => <button key={item.id} type="button" onClick={() => onSelectProduct(item)} className="overflow-hidden rounded-xl border bg-card text-left transition hover:-translate-y-0.5 hover:shadow-md">{item.data.image ? <SiteImage src={item.data.image} alt={item.title} sizes="(max-width: 640px) 50vw, 220px" className="aspect-[4/3] w-full object-cover" /> : <div className="grid aspect-[4/3] place-items-center bg-muted text-muted-foreground"><Package className="h-7 w-7" /></div>}<span className="block line-clamp-2 px-3 pt-2 text-xs font-semibold">{item.title}</span><span className="block px-3 pb-3 pt-1 text-sm font-bold text-site">{money(Number(item.amount ?? item.data.price ?? 0))}</span></button>)}</div>
          </section>}
        </div>
      </section>
    </div>
  );
}