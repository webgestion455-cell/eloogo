import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Heart, PackageCheck, Search, ShoppingBag, ShieldCheck, Store, Truck, X } from "lucide-react";

type Category = { id: string; slug: string; name_fr: string; name_en: string };
type Variant = { id: string; sku: string; title: string; price_minor: number | null; active: boolean; inventory?: { quantity_available: number; quantity_reserved: number } | null };
type Product = {
  id: string; slug: string; title: string; description: string; brand: string | null;
  currency: string; price_minor: number; compare_at_price_minor: number | null; condition: string;
  category_id: string; variants: Variant[]; media?: Array<{url:string|null;alt_text:string;media_type:string}>; store: { name: string; slug: string; country_code: string };
};

function money(amountMinor: number, currency: string) {
  const digits = new Intl.NumberFormat("fr-FR", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(amountMinor / (10 ** digits));
}
function guestCredential() {
  const key = "eloogo_marketplace_guest";
  let token = "";
  try { token = window.localStorage.getItem(key) ?? ""; } catch { /* storage may be disabled */ }
  if (!/^[A-Za-z0-9_-]{32,160}$/.test(token)) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    try { window.localStorage.setItem(key, token); } catch { /* request can be retried after storage permission */ }
  }
  return token;
}

export const Route = createFileRoute("/marketplace")({
  head: () => ({
    meta: [
      { title: "ElooGo Marketplace — Découvrez, comparez et achetez" },
      { name: "description", content: "Découvrez des produits et boutiques sélectionnés sur ElooGo Marketplace." },
      { property: "og:title", content: "ElooGo Marketplace" },
      { property: "og:description", content: "Une nouvelle façon de découvrir les boutiques et produits." },
    ],
  }),
  component: MarketplacePage,
});

function MarketplacePage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("eloogo_marketplace_favorites") || "[]");
      if (Array.isArray(saved)) setFavorites(saved.filter((x): x is string => typeof x === "string"));
    } catch { /* ignore invalid local preference data */ }
    void fetch("/api/marketplace/categories").then(async r => r.ok ? r.json() : { items: [] })
      .then(data => setCategories(Array.isArray(data.items) ? data.items : []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError("");
    const params = new URLSearchParams({ limit: "36" });
    if (query.trim()) params.set("q", query.trim());
    if (category) params.set("category", category);
    const timer = window.setTimeout(() => {
      void fetch(`/api/marketplace/products?${params.toString()}`)
        .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error || "Catalogue indisponible"); return data; })
        .then(data => { if (alive) setProducts(Array.isArray(data.items) ? data.items : []); })
        .catch(() => { if (alive) setError("Le catalogue est momentanément indisponible. Réessayez dans quelques instants."); })
        .finally(() => { if (alive) setLoading(false); });
    }, 220);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [query, category]);

  const totalFavorites = favorites.length;
  function toggleFavorite(id: string) {
    setFavorites(current => {
      const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
      try { localStorage.setItem("eloogo_marketplace_favorites", JSON.stringify(next)); } catch { /* local preference only */ }
      return next;
    });
  }
  async function addToCart(product: Product) {
    const variant = product.variants?.find(v => v.active && ((v.inventory?.quantity_available ?? 0) - (v.inventory?.quantity_reserved ?? 0)) > 0);
    if (!variant) { setNotice("Ce produit n'est pas disponible actuellement."); return; }
    setAdding(product.id); setNotice("");
    try {
      const response = await fetch("/api/marketplace/cart/items", {
        method: "PUT", headers: { "content-type": "application/json", "x-marketplace-guest-token": guestCredential() },
        body: JSON.stringify({ variantId: variant.id, quantity: 1, currency: product.currency }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "CART_UPDATE_FAILED");
      setNotice("Produit ajouté à votre panier.");
    } catch (e) {
      setNotice(e instanceof Error && e.message === "MARKETPLACE_INSUFFICIENT_STOCK" ? "Stock insuffisant." : "Impossible d'ajouter ce produit. Vérifiez sa disponibilité et réessayez.");
    } finally { setAdding(null); }
  }

  const availableCount = useMemo(() => products.filter(p => p.variants?.some(v => v.active && ((v.inventory?.quantity_available ?? 0) - (v.inventory?.quantity_reserved ?? 0)) > 0)).length, [products]);

  return (
    <main className="min-h-screen bg-[#f7f7f8] text-[#18181b]">
      <header className="sticky top-0 z-40 border-b border-black/5 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center gap-4 px-4 sm:px-6 lg:px-8">
          <a href="/marketplace" className="flex shrink-0 items-center gap-2.5" aria-label="ElooGo Marketplace accueil">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#6d234d] text-lg font-black text-white">E</span>
            <span className="leading-tight"><span className="block text-lg font-extrabold tracking-tight">ElooGo</span><span className="block text-[10px] font-semibold uppercase tracking-[.2em] text-[#8a416b]">Marketplace</span></span>
          </a>
          <div className="mx-auto hidden w-full max-w-2xl items-center rounded-2xl border border-[#e6e3e7] bg-[#f8f7f9] px-4 focus-within:border-[#8a416b] md:flex">
            <Search className="h-4 w-4 text-zinc-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un produit, une marque, une boutique…" className="h-11 w-full bg-transparent px-3 text-sm outline-none placeholder:text-zinc-400" aria-label="Rechercher dans le catalogue" />
            {query && <button onClick={() => setQuery("")} className="rounded-full p-1 text-zinc-400 hover:bg-zinc-200" aria-label="Effacer la recherche"><X className="h-4 w-4" /></button>}
          </div>
          <nav className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <a href="/marketplace/orders" className="hidden h-10 items-center gap-2 rounded-xl px-2 text-sm font-semibold hover:bg-zinc-100 sm:flex"><PackageCheck className="h-5 w-5"/><span>Commandes</span></a><a href="/marketplace/favorites" className="relative flex h-10 items-center gap-2 rounded-xl px-2 text-sm font-semibold hover:bg-zinc-100" aria-label={`Favoris, ${totalFavorites}`}><Heart className="h-5 w-5" /><span className="hidden lg:inline">Favoris</span>{totalFavorites > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#8a416b] px-1 text-[10px] text-white">{totalFavorites}</span>}</a>
            <a href="/marketplace/cart" className="flex h-10 items-center gap-2 rounded-xl bg-[#6d234d] px-3 text-sm font-semibold text-white hover:bg-[#57203f]"><ShoppingBag className="h-4 w-4" /><span className="hidden sm:inline">Panier</span></a>
          </nav>
        </div>
        <div className="border-t border-black/5 px-4 py-2 md:hidden">
          <div className="mx-auto flex max-w-3xl items-center rounded-xl border border-zinc-200 bg-zinc-50 px-3"><Search className="h-4 w-4 text-zinc-400" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un produit…" className="h-10 w-full bg-transparent px-2 text-sm outline-none" /></div>
        </div>
      </header>

      <section className="mx-auto max-w-[1440px] px-4 pb-7 pt-6 sm:px-6 lg:px-8 lg:pt-10">
        <div className="relative overflow-hidden rounded-[28px] bg-[#211522] px-6 py-9 text-white sm:px-10 sm:py-12 lg:px-14">
          <div className="pointer-events-none absolute -right-20 -top-36 h-96 w-96 rounded-full bg-[#9c4d7a]/35 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-40 right-1/3 h-72 w-72 rounded-full bg-[#d0a2bd]/15 blur-3xl" />
          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[.18em] text-[#f1d5e5]"><span className="h-1.5 w-1.5 rounded-full bg-[#e5a5cb]" /> Le commerce prend une nouvelle dimension</span>
            <h1 className="mt-5 max-w-xl text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">Trouvez ce que vous aimez. <span className="text-[#e8b8d4]">Soutenez les bonnes boutiques.</span></h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-white/70 sm:text-base">Explorez les produits et découvrez des vendeurs vérifiés sur ElooGo Marketplace.</p>
            <a href="#catalogue" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#371c30] transition hover:-translate-y-0.5 hover:bg-[#f8eaf2]">Explorer le catalogue <ArrowRight className="h-4 w-4" /></a>
          </div>
          <div className="relative mt-8 grid max-w-xl grid-cols-3 gap-3 border-t border-white/15 pt-5 sm:absolute sm:bottom-9 sm:right-10 sm:mt-0 sm:w-[390px] sm:border-0 sm:pt-0">
            <div><div className="text-xl font-bold">Vendeurs</div><div className="mt-1 text-[11px] text-white/60">indépendants & pros</div></div>
            <div><div className="text-xl font-bold">FR / EN</div><div className="mt-1 text-[11px] text-white/60">deux langues</div></div>
            <div><div className="text-xl font-bold">Sécurisé</div><div className="mt-1 text-[11px] text-white/60">parcours encadré</div></div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-center gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4"><ShieldCheck className="h-5 w-5 shrink-0 text-[#8a416b]" /><div><div className="text-sm font-bold">Vendeurs vérifiés</div><div className="text-xs text-zinc-500">Statut contrôlé avant publication</div></div></div>
          <div className="flex items-center gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4"><ShoppingBag className="h-5 w-5 shrink-0 text-[#8a416b]" /><div><div className="text-sm font-bold">Panier protégé</div><div className="text-xs text-zinc-500">Prix et stock revérifiés côté serveur</div></div></div>
          <div className="flex items-center gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4"><Truck className="h-5 w-5 shrink-0 text-[#8a416b]" /><div><div className="text-sm font-bold">Livraison vendeur</div><div className="text-xs text-zinc-500">Modalités affichées selon disponibilité</div></div></div>
        </div>
      </section>

      <section id="catalogue" className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[.2em] text-[#8a416b]">Découvrir</p><h2 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Le catalogue</h2><p className="mt-1 text-sm text-zinc-500">{loading ? "Chargement des produits…" : `${products.length} produit(s) affiché(s) · ${availableCount} disponible(s)`}</p></div>
          <a href="/marketplace/seller" className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-bold hover:border-[#8a416b] hover:text-[#8a416b]"><Store className="h-4 w-4" /> Vendre sur ElooGo</a>
        </div>
        <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
          <button onClick={() => setCategory("")} className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${!category ? "bg-[#6d234d] text-white" : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"}`}>Tout voir</button>
          {categories.map(c => <button key={c.id} onClick={() => setCategory(c.id)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${category === c.id ? "bg-[#6d234d] text-white" : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"}`}>{c.name_fr}</button>)}
        </div>
        {notice && <div role="status" className="mt-4 flex items-center justify-between rounded-xl border border-[#e8d5e1] bg-[#fff8fc] px-4 py-3 text-sm text-[#6d234d]">{notice}<button onClick={() => setNotice("")} aria-label="Fermer"><X className="h-4 w-4" /></button></div>}
        {error && <div role="alert" className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{error}</div>}
        {loading && <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{Array.from({length:10},(_,i)=><div key={i} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white"><div className="aspect-[4/3] animate-pulse bg-zinc-100" /><div className="space-y-2 p-3"><div className="h-3 w-2/3 animate-pulse rounded bg-zinc-100" /><div className="h-4 w-1/2 animate-pulse rounded bg-zinc-100" /></div></div>)}</div>}
        {!loading && !error && products.length === 0 && <div className="mt-8 rounded-3xl border border-dashed border-zinc-300 bg-white px-5 py-16 text-center"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f6edf2] text-[#8a416b]"><ShoppingBag className="h-6 w-6" /></div><h3 className="mt-4 text-lg font-bold">Aucun produit pour le moment</h3><p className="mx-auto mt-2 max-w-md text-sm text-zinc-500">Essayez une autre recherche ou revenez plus tard. Les nouvelles boutiques apparaîtront ici dès leur validation.</p><button onClick={() => {setQuery("");setCategory("");}} className="mt-5 rounded-xl bg-[#6d234d] px-4 py-2.5 text-sm font-bold text-white">Réinitialiser les filtres</button></div>}
        {!loading && !error && products.length > 0 && <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {products.map(product => {
            const variant = product.variants?.find(v => v.active);
            const price = variant?.price_minor ?? product.price_minor;
            const stock = product.variants?.reduce((n,v)=>n+Math.max(0,(v.inventory?.quantity_available ?? 0)-(v.inventory?.quantity_reserved ?? 0)),0) ?? 0;
            const saved = favorites.includes(product.id);
            return <article key={product.id} className="group overflow-hidden rounded-2xl border border-zinc-200/90 bg-white transition duration-200 hover:-translate-y-1 hover:border-[#d9bfd0] hover:shadow-[0_16px_38px_-22px_rgba(66,28,54,.35)]">
              <a href={`/marketplace/products/${encodeURIComponent(product.id)}`} className="block">
                <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-gradient-to-br from-[#f4edf2] via-[#f8f6f7] to-[#ece7ec]">
                  {product.media?.find(m=>m.media_type==="image"&&m.url)?.url ? <img src={product.media.find(m=>m.media_type==="image"&&m.url)!.url!} alt={product.media.find(m=>m.media_type==="image"&&m.url)?.alt_text||product.title} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105"/> : <div className="grid h-16 w-16 place-items-center rounded-[22px] border border-white/80 bg-white/75 text-[#8a416b] shadow-sm"><ShoppingBag className="h-7 w-7" /></div>}
                  <span className="absolute bottom-2 left-2 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold text-zinc-600">{product.condition === "used" ? "Seconde main" : product.condition === "refurbished" ? "Reconditionné" : "Neuf"}</span>
                </div>
                <div className="p-3 sm:p-3.5">
                  <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{product.brand || product.store?.name || "Boutique ElooGo"}</p>
                  <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-zinc-800">{product.title}</h3>
                  <div className="mt-2 text-base font-extrabold tracking-tight text-[#6d234d]">{money(price, product.currency)}</div>
                  {product.compare_at_price_minor && product.compare_at_price_minor > price && <div className="text-xs text-zinc-400 line-through">{money(product.compare_at_price_minor, product.currency)}</div>}
                  <div className="mt-2 flex items-center gap-1.5 text-[10px] text-zinc-500"><Store className="h-3 w-3" /><span className="truncate">{product.store?.name}</span></div>
                </div>
              </a>
              <div className="flex items-center gap-2 border-t border-zinc-100 p-2.5">
                <a href={`/marketplace/stores/${encodeURIComponent(product.store?.slug||"")}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-zinc-200 text-zinc-500 hover:border-[#d9bfd0] hover:text-[#8a416b]" aria-label="Voir la boutique"><Store className="h-4 w-4"/></a>
                <button onClick={() => void addToCart(product)} disabled={adding === product.id || stock <= 0} className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#6d234d] px-2 text-xs font-bold text-white transition hover:bg-[#57203f] disabled:cursor-not-allowed disabled:bg-zinc-300">{adding === product.id ? "Ajout…" : stock > 0 ? "Ajouter" : "Indisponible"}</button>
                <button onClick={() => toggleFavorite(product.id)} className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition ${saved ? "border-[#e6c6d8] bg-[#fbf1f7] text-[#8a416b]" : "border-zinc-200 text-zinc-500 hover:border-[#d9bfd0] hover:text-[#8a416b]"}`} aria-label={saved ? "Retirer des favoris" : "Ajouter aux favoris"}><Heart className={`h-4 w-4 ${saved ? "fill-current" : ""}`} /></button>
              </div>
            </article>;
          })}
        </div>}
      </section>
      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div><div className="font-extrabold">ElooGo Marketplace</div><p className="mt-1 text-xs text-zinc-500">Découvrez des boutiques. Achetez en toute confiance.</p></div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-zinc-500"><a href="/marketplace/seller" className="hover:text-[#8a416b]">Devenir vendeur</a><a href="/terms" className="hover:text-[#8a416b]">Conditions</a><a href="/privacy" className="hover:text-[#8a416b]">Confidentialité</a><a href="/" className="hover:text-[#8a416b]">ElooGo</a></div>
        </div>
      </footer>
    </main>
  );
}
