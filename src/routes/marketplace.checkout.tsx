import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MarketplaceCheckoutLayout } from "@/components/marketplace/MarketplaceLayouts";
import { MarketplaceCountryField, getMarketplaceCallingCode } from "@/components/marketplace/MarketplaceCountryField";
import { ArrowLeft, CheckCircle2, LockKeyhole, ShieldCheck, ShoppingBag, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { createMarketplaceFedaPayCheckout } from "@/lib/payments.functions";
import { createGuestMarketplaceFedaPayCheckout, getMarketplacePaymentOptions } from "@/lib/marketplace-payments.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/marketplace/checkout")({
  head: () => ({ meta: [{ title: "Finaliser ma commande — ElooGo Marketplace" }, { name: "robots", content: "noindex" }] }),
  component: MarketplaceCheckoutPage,
});

type CartLine = { product_id: string; quantity: number; title: string; price: number; currency: string; image: string; seller_name: string; seller_id: string | null; tenant_id: string | null; shipping_fee: number; available?: boolean; available_quantity?: number | null };
const CART_KEY = "eloogo_marketplace_guest_cart";
const DRAFT_KEY = "eloogo_marketplace_checkout_draft";
const IDEMPOTENCY_KEY = "eloogo_marketplace_checkout_idempotency";
const GUEST_TOKEN_KEY = "eloogo_marketplace_guest_checkout_token";
const GUEST_ORDER_RESULT_KEY = "eloogo_marketplace_guest_checkout_result";
const GUEST_TRACKING_KEY = "eloogo_marketplace_guest_tracking";
const money = (n: number, c: string) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n) + " " + c;
function uuid() { return crypto.randomUUID(); }
function guestLines(): CartLine[] { try { const value = JSON.parse(localStorage.getItem(CART_KEY) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } }

function MarketplaceCheckoutPage() {
  const navigate = useNavigate();
  const loadPaymentOptions = useServerFn(getMarketplacePaymentOptions);
  const startAuthenticatedFedaPay = useServerFn(createMarketplaceFedaPayCheckout);
  const startGuestFedaPay = useServerFn(createGuestMarketplaceFedaPayCheckout);
  const lock = useRef(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(["cash_on_delivery"]);
  const [paymentMethod, setPaymentMethod] = useState<"cash_on_delivery" | "fedapay">("cash_on_delivery");
  const [orderResult, setOrderResult] = useState<any>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [addressComplement, setAddressComplement] = useState("");
  const [region, setRegion] = useState("");
  const [addressSuggestions, setAddressSuggestions] = useState<any[]>([]);
  const [addressSuggestBusy, setAddressSuggestBusy] = useState(false);
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("Bénin");
  const [note, setNote] = useState("");
  const currency = lines[0]?.currency ?? "XOF";
  const mixed = lines.some((line) => line.currency !== currency);
  const totalsByCurrency = useMemo(() => {
    const totals = new Map<string, { subtotal: number; shipping: number }>();
    for (const line of lines) { const code = line.currency || "XOF"; const current = totals.get(code) ?? { subtotal: 0, shipping: 0 }; current.subtotal += Number(line.price) * line.quantity; totals.set(code, current); }
    const bySeller = new Map<string, { currency: string; fee: number }>();
    for (const line of lines) bySeller.set((line.seller_id ?? line.tenant_id ?? line.product_id) + ":" + line.currency, { currency: line.currency || "XOF", fee: Number(line.shipping_fee ?? 0) });
    for (const item of bySeller.values()) { const current = totals.get(item.currency) ?? { subtotal: 0, shipping: 0 }; current.shipping += item.fee; totals.set(item.currency, current); }
    return [...totals.entries()].map(([code, values]) => ({ currency: code, ...values }));
  }, [lines]);

  useEffect(() => {
    let active = true;
    void loadPaymentOptions().then((result) => {
      if (!active) return;
      const methods = Array.isArray(result?.methods) ? result.methods.filter((method: string) => method === "cash_on_delivery" || method === "fedapay") : ["cash_on_delivery"];
      setPaymentMethods(methods.includes("cash_on_delivery") ? methods : ["cash_on_delivery"]);
    }).catch(() => { if (active) setPaymentMethods(["cash_on_delivery"]); });
    return () => { active = false; };
  }, [loadPaymentOptions]);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(GUEST_ORDER_RESULT_KEY) || "null");
      if (saved?.order_id && saved?.order_number) setOrderResult(saved);
    } catch { /* Ignore an invalid stored confirmation. */ }
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!alive) return;
        setAuthenticated(Boolean(auth.user));
        if (!auth.user) {
          setLines(guestLines());
          try {
            const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
            if (draft) {
              setName(draft.name ?? ""); setPhone(draft.phone ?? ""); setEmail(draft.email ?? "");
              setAddress(draft.address ?? ""); setCity(draft.city ?? ""); setCountry(draft.country ?? "Bénin"); setAddressComplement(draft.addressComplement ?? ""); setRegion(draft.region ?? "");
              setNote(draft.note ?? ""); sessionStorage.removeItem(DRAFT_KEY);
            }
          } catch { /* Ignore an invalid guest draft. */ }
          return;
        }
        let pending = guestLines();
        while (pending.length) {
          const item = pending[0];
          const { error: mergeError } = await (supabase as any).rpc("marketplace_cart_add", { p_product: item.product_id, p_quantity: item.quantity });
          if (mergeError) {
            toast.error("Un article invité n’a pas pu être synchronisé. Vérifiez votre panier.");
            break;
          }
          pending = pending.slice(1);
          localStorage.setItem(CART_KEY, JSON.stringify(pending));
        }
        if (!pending.length) window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
        const { data, error } = await (supabase as any).rpc("marketplace_cart_get");
        if (error) throw error;
        if (!alive) return;
        setLines((data ?? []) as CartLine[]);
        setEmail(auth.user.email ?? "");
        const { data: saved } = await (supabase as any).from("marketplace_buyer_addresses").select("recipient_name,phone,address,city,country").eq("user_id", auth.user.id).eq("is_default", true).maybeSingle();
        if (!alive) return;
        if (saved) { setName(saved.recipient_name ?? ""); setPhone(saved.phone ?? ""); setAddress(saved.address ?? ""); setCity(saved.city ?? ""); setCountry(saved.country ?? "Bénin"); }
        try { const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null"); if (draft) { setName(draft.name ?? ""); setPhone(draft.phone ?? ""); setEmail(draft.email ?? auth.user.email ?? ""); setAddress(draft.address ?? ""); setCity(draft.city ?? ""); setCountry(draft.country ?? "Bénin"); setNote(draft.note ?? ""); sessionStorage.removeItem(DRAFT_KEY); } } catch { /* Ignore an invalid draft. */ }
      } catch { toast.error("Impossible de charger les informations de commande."); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [navigate]);

  useEffect(() => {
    if (address.trim().length < 3) { setAddressSuggestions([]); setAddressSuggestBusy(false); return; }
    let active = true;
    const timer = window.setTimeout(async () => {
      setAddressSuggestBusy(true);
      try {
        const response = await fetch("/api/geocode?q=" + encodeURIComponent(address.trim()) + "&lang=fr", { headers: { Accept: "application/geo+json, application/json" } });
        if (!response.ok) throw new Error("geocoding_unavailable");
        const payload = await response.json();
        if (active) setAddressSuggestions(Array.isArray(payload.features) ? payload.features.slice(0,6) : []);
      } catch { if (active) setAddressSuggestions([]); }
      finally { if (active) setAddressSuggestBusy(false); }
    }, 450);
    return () => { active = false; window.clearTimeout(timer); };
  }, [address]);
  useEffect(() => {
    if (authenticated || loading || orderResult) return;
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ name, phone, email, address, addressComplement, region, city, country, note })); }
    catch { /* Session storage may be unavailable. */ }
  }, [authenticated, loading, orderResult, name, phone, email, address, city, country, note]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || busy) return;
    if (!lines.length) { toast.error("Votre panier est vide."); return; }
    if (!name.trim() || !phone.trim() || !address.trim() || !city.trim() || !country.trim()) { toast.error("Complétez vos coordonnées et l’adresse de livraison."); return; }
    if (paymentMethod === "fedapay" && (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim()))) { toast.error("Une adresse e-mail valide est nécessaire pour le paiement sécurisé."); return; }
    if (!paymentMethods.includes(paymentMethod)) { toast.error("Ce moyen de paiement n’est plus disponible. Actualisez le checkout."); return; }
    if (mixed) { toast.error("Plusieurs devises sont présentes. Séparez les achats par devise."); return; }
    lock.current = true; setBusy(true);
    try {
      let current: CartLine[];
      if (authenticated) {
        const { data: latest, error: latestError } = await (supabase as any).rpc("marketplace_cart_get");
        if (latestError) throw latestError;
        current = (latest ?? []) as CartLine[];
      } else {
        current = guestLines();
      }
      if (!current.length) throw new Error("empty_cart");
      const signature = (items: CartLine[]) => JSON.stringify(items.map((item) => [item.product_id, Number(item.quantity), Number(item.price), item.currency, Number(item.shipping_fee ?? 0), item.available !== false]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
      if (signature(current) !== signature(lines)) { setLines(current); toast.info("Les prix, stocks ou frais ont changé. Vérifiez le récapitulatif avant de confirmer."); return; }
      const fingerprint = JSON.stringify({
        items: current.map((item) => [item.product_id, Number(item.quantity)]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
        buyer: [name.trim(), phone.trim(), email.trim(), address.trim(), city.trim(), country.trim()],
      });
      let saved: { fingerprint?: string; key?: string } | null = null;
      try { saved = JSON.parse(sessionStorage.getItem(IDEMPOTENCY_KEY) || "null"); } catch { saved = null; }
      const key = saved?.fingerprint === fingerprint && saved.key ? saved.key : uuid();
      sessionStorage.setItem(IDEMPOTENCY_KEY, JSON.stringify({ fingerprint, key }));
      let result: any;
      if (authenticated) {
        const response = paymentMethod === "fedapay"
          ? await (supabase as any).rpc("marketplace_checkout_fedapay_idempotent", {
              p_items: current.map((item) => ({ product_id: item.product_id, quantity: item.quantity })),
              p_name: name.trim(), p_phone: phone.trim(), p_email: email.trim(),
              p_address: { address: address.trim(), complement: addressComplement.trim() || null, region: region.trim() || null, city: city.trim(), country: country.trim() },
              p_note: note.trim() || null, p_idempotency_key: key,
            })
          : await (supabase as any).rpc("marketplace_checkout_manual_idempotent", {
              p_items: current.map((item) => ({ product_id: item.product_id, quantity: item.quantity })),
              p_name: name.trim(), p_phone: phone.trim(), p_email: email.trim() || null,
              p_address: { address: address.trim(), city: city.trim(), country: country.trim() },
              p_note: note.trim() || null, p_idempotency_key: key,
            });
        if (response.error) throw response.error;
        result = response.data;
      } else {
        let guestToken = sessionStorage.getItem(GUEST_TOKEN_KEY);
        if (!guestToken) {
          guestToken = uuid() + uuid();
          sessionStorage.setItem(GUEST_TOKEN_KEY, guestToken);
        }
        const response = await (supabase as any).rpc("marketplace_checkout_guest", {
          p_items: current.map((item) => ({ product_id: item.product_id, quantity: item.quantity })),
          p_name: name.trim(), p_phone: phone.trim(), p_email: email.trim() || null,
          p_address: { address: address.trim(), city: city.trim(), country: country.trim() },
          p_payment_method: paymentMethod, p_guest_token: guestToken,
          p_idempotency_key: key, p_note: note.trim() || null,
        });
        if (response.error) throw response.error;
        result = response.data;
      }
      if (!result?.order_id) throw new Error("checkout_result_missing");
      if (!authenticated) {
        sessionStorage.removeItem(GUEST_TOKEN_KEY);
        sessionStorage.removeItem(DRAFT_KEY);
        const guestTracking = { order_number: result.order_number, token: guestToken };
        localStorage.setItem(GUEST_TRACKING_KEY, JSON.stringify(guestTracking));
        const confirmedResult = { ...result, tracking_token: guestToken };
        sessionStorage.setItem(GUEST_ORDER_RESULT_KEY, JSON.stringify(confirmedResult));
        if (paymentMethod === "fedapay") {
          const payment = await startGuestFedaPay({ data: { orderId: result.order_id, guestToken: guestToken!, phone: phone.trim(), country: country.trim(), email: email.trim() } });
          if (payment.status !== "redirect" || !payment.url) throw new Error("payment_provider_error");
          sessionStorage.removeItem(IDEMPOTENCY_KEY);
          localStorage.removeItem(CART_KEY);
          window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
          window.location.assign(payment.url);
          return;
        }
        sessionStorage.removeItem(IDEMPOTENCY_KEY);
        localStorage.removeItem(CART_KEY);
        window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
        toast.success("Votre commande a été enregistrée.");
        setOrderResult(confirmedResult);
        return;
      }
      if (paymentMethod === "fedapay") {
        const payment = await startAuthenticatedFedaPay({ data: { orderId: result.order_id, phone: phone.trim(), country: country.trim(), email: email.trim() || undefined } });
        if (payment.status !== "redirect" || !payment.url) throw new Error("payment_provider_error");
        sessionStorage.removeItem(IDEMPOTENCY_KEY);
        localStorage.removeItem(CART_KEY);
        window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
        window.location.assign(payment.url);
        return;
      }
      sessionStorage.removeItem(IDEMPOTENCY_KEY);
      localStorage.removeItem(CART_KEY);
      window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
      toast.success("Votre commande a été enregistrée.");
      await navigate({ to: "/marketplace/commande/$orderId", params: { orderId: result.order_id } });
    } catch (error) {
      const message = String((error as any)?.message ?? "");
      toast.error(message.includes("insufficient_stock") ? "Le stock disponible a changé. Actualisez le panier." : message.includes("item_unavailable") ? "Un produit n’est plus disponible." : message.includes("invalid_address") ? "Vérifiez l’adresse, la ville et le pays." : message.includes("buyer_contact_required") ? "Vérifiez votre nom et votre numéro de téléphone." : message.includes("empty_cart") ? "Votre panier est vide." : "La commande n’a pas pu être enregistrée. Vous pouvez réessayer sans créer de doublon.");
    } finally { lock.current = false; setBusy(false); }
  }

  return (
    <MarketplaceCheckoutLayout step={2}>
      <div className="mx-auto w-full max-w-7xl px-0 py-2 sm:px-0 sm:py-4">
        <Link to="/marketplace/panier" className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Retour au panier</Link>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">Commande sécurisée</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Finaliser ma commande</h1><p className="mt-2 text-sm text-muted-foreground">Renseignez vos coordonnées et votre adresse pour organiser la livraison de votre commande.</p></div><div className="flex items-center gap-2 rounded-full border bg-card px-3 py-2 text-xs font-medium text-muted-foreground"><LockKeyhole className="h-4 w-4 text-primary" /> Validation serveur</div></div>
        {orderResult ? <section className="mt-8 rounded-3xl border bg-card px-6 py-12 text-center shadow-soft sm:px-10">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600"><CheckCircle2 className="h-8 w-8" /></div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[.16em] text-primary">Commande enregistrée</p>
          <h2 className="mt-2 text-2xl font-semibold sm:text-3xl">Merci pour votre achat !</h2>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground">Votre commande <strong>#{orderResult.order_number}</strong> a été enregistrée et transmise aux boutiques concernées.</p>
          <div className="mx-auto mt-6 max-w-sm rounded-2xl bg-muted/60 p-4 text-left">
            <div className="flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Total confirmé</span><strong>{money(Number(orderResult.total), String(orderResult.currency))}</strong></div>
            <div className="mt-2 flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Paiement</span><strong>À la livraison · En attente</strong></div>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">Votre code privé permet de retrouver et de suivre cette commande en toute sécurité. Conservez-le précieusement.</p>
          {orderResult.tracking_token && <div className="mx-auto mt-4 max-w-lg rounded-xl border bg-muted/40 p-3 text-left">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Code privé de suivi</p>
            <div className="mt-2 flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 break-all text-xs">{orderResult.tracking_token}</code><Button type="button" variant="outline" size="sm" onClick={() => { void navigator.clipboard?.writeText(String(orderResult.tracking_token)).then(() => toast.success("Code de suivi copié."), () => toast.error("Copie impossible sur cet appareil.")); }}>Copier</Button></div>
          </div>}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild className="h-11 rounded-full px-6"><Link to="/marketplace/suivi">Suivre ma commande</Link></Button>
            <Button asChild variant="outline" className="h-11 rounded-full px-6"><Link to="/marketplace" onClick={() => { sessionStorage.removeItem(GUEST_ORDER_RESULT_KEY); }}>Continuer mes achats</Link></Button>
          </div>
        </section> : loading ? <div className="mt-8 rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground">Préparation du checkout…</div>
          : !lines.length ? <div className="mt-8 rounded-3xl border bg-card px-6 py-14 text-center"><ShoppingBag className="mx-auto h-11 w-11 text-primary/70" /><h2 className="mt-4 text-xl font-semibold">Votre panier est vide</h2><Button asChild className="mt-6 rounded-full"><Link to="/marketplace">Retourner au catalogue</Link></Button></div>
          : <form onSubmit={submit} className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
            <div className="space-y-5">
              <section className="rounded-3xl border bg-card p-5 sm:p-7"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">1</span><div><h2 className="font-semibold">Informations client</h2><p className="text-xs text-muted-foreground">Coordonnées nécessaires au suivi et à la livraison.</p></div></div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="buyer-name">Nom complet</Label><Input id="buyer-name" required autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Votre nom et prénom" /></div><div className="space-y-1.5"><Label htmlFor="buyer-phone">Téléphone</Label><Input id="buyer-phone" required autoComplete="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+229…" /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="buyer-email">E-mail</Label><Input id="buyer-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.com" /></div></div>
              </section>
              <section className="rounded-3xl border bg-card p-5 sm:p-7"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">2</span><div><h2 className="font-semibold">Adresse de livraison</h2><p className="text-xs text-muted-foreground">Les frais sont établis par boutique et revérifiés au moment de la commande.</p></div></div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2"><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="shipping-address">Adresse, quartier ou repère</Label><Input id="shipping-address" required autoComplete="street-address" maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Quartier, rue, repère géographique…" aria-autocomplete="list" aria-controls="shipping-address-suggestions" />{(addressSuggestBusy||addressSuggestions.length>0)&&<div id="shipping-address-suggestions" role="listbox" aria-label="Suggestions d’adresse" className="overflow-hidden rounded-xl border bg-card shadow-lg">{addressSuggestBusy&&<p className="px-3 py-2 text-xs text-muted-foreground">Recherche de localités…</p>}{addressSuggestions.map((feature:any,index:number)=>{const p=feature.properties??{};const line=[p.housenumber,p.street??p.name].filter(Boolean).join(" ");const locality=p.city??p.town??p.village??p.municipality??p.district??"";const label=[line||p.name,locality,p.state,p.country].filter(Boolean).join(", ");return <button key={String(p.osm_id??index)} type="button" role="option" onClick={()=>{setAddress(line||p.name||label);if(locality)setCity(locality);if(p.state)setRegion(p.state);if(p.country)setCountry(p.country);setAddressSuggestions([]);}} className="block min-h-11 w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted">{label}</button>;})}</div>}<p className="text-[11px] text-muted-foreground">Suggestions géographiques gratuites lorsqu’elles sont disponibles. Vous pouvez toujours saisir l’adresse librement.</p></div><div className="space-y-1.5"><Label htmlFor="shipping-complement">Complément d’adresse</Label><Input id="shipping-complement" maxLength={180} value={addressComplement} onChange={(e)=>setAddressComplement(e.target.value)} placeholder="Immeuble, étage, repère…" /></div><div className="space-y-1.5"><Label htmlFor="shipping-region">Département / région</Label><Input id="shipping-region" maxLength={100} value={region} onChange={(e)=>setRegion(e.target.value)} placeholder="Littoral, Atlantique…" /></div><div className="space-y-1.5"><Label htmlFor="shipping-city">Ville / commune</Label><Input id="shipping-city" required autoComplete="address-level2" maxLength={100} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Cotonou" /></div><div className="space-y-1.5"><Label htmlFor="shipping-country">Pays</Label><MarketplaceCountryField id="shipping-country" value={country} onChange={(next)=>{setCountry(next);const dial=getMarketplaceCallingCode(next);if(dial&&!phone.trim())setPhone(dial+" ");}} /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="delivery-note">Instructions (facultatif)</Label><Textarea id="delivery-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Repères, horaires ou consignes pour la livraison…" /></div></div>
              </section>
              <section className="rounded-3xl border bg-card p-5 sm:p-7"><div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">3</span><div><h2 className="font-semibold">Mode de paiement</h2><p className="text-xs text-muted-foreground">Seuls les moyens réellement activés et vérifiés par ElooGo sont proposés.</p></div></div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <button type="button" aria-pressed={paymentMethod === "cash_on_delivery"} onClick={() => setPaymentMethod("cash_on_delivery")} className={"rounded-2xl border p-4 text-left transition " + (paymentMethod === "cash_on_delivery" ? "border-primary bg-primary/[.04] ring-1 ring-primary/20" : "hover:border-primary/40")}>
                    <span className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 className="h-4 w-4 text-primary" /> Paiement à la livraison</span><span className="mt-2 block text-xs leading-5 text-muted-foreground">Réglez directement à la réception, selon les modalités de livraison du vendeur.</span>
                  </button>
                  {paymentMethods.includes("fedapay") && <button type="button" aria-pressed={paymentMethod === "fedapay"} onClick={() => setPaymentMethod("fedapay")} className={"rounded-2xl border p-4 text-left transition " + (paymentMethod === "fedapay" ? "border-primary bg-primary/[.04] ring-1 ring-primary/20" : "hover:border-primary/40")}>
                    <span className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-primary" /> Paiement en ligne sécurisé</span>
                    <span className="mt-2 block text-xs leading-5 text-muted-foreground">Carte bancaire ou Mobile Money via FedaPay. Le choix exact dépend du pays et de l’opérateur.</span>
                    <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Réseaux disponibles selon le pays">
                      <span className="inline-flex h-9 items-center rounded-lg border bg-background px-2.5"><svg viewBox="0 0 54 20" role="img" aria-label="Visa" className="h-5 w-[54px]"><text x="1" y="16" fill="#1A1F71" fontSize="18" fontWeight="900" fontStyle="italic">VISA</text></svg></span>
                      <span className="inline-flex h-9 items-center rounded-lg border bg-background px-2.5"><svg viewBox="0 0 48 22" role="img" aria-label="Mastercard" className="h-5 w-12"><circle cx="17" cy="11" r="9" fill="#EB001B"/><circle cx="29" cy="11" r="9" fill="#F79E1B" fillOpacity=".95"/><path d="M23 4.4a9 9 0 0 1 0 13.2 9 9 0 0 1 0-13.2" fill="#FF5F00"/></svg></span>
                      <span className="inline-flex h-9 items-center rounded-lg border bg-background px-2"><svg viewBox="0 0 62 22" role="img" aria-label="Moov Money" className="h-5 w-[62px]"><path d="M3 4h14l-5 7 5 7H3l5-7z" fill="#159447"/><text x="20" y="15" fill="#147B45" fontSize="10" fontWeight="800">MOOV</text></svg></span>
                      <span className="inline-flex h-9 items-center rounded-lg border bg-background px-2"><svg viewBox="0 0 56 22" role="img" aria-label="Airtel Money" className="h-5 w-14"><path d="M8 2c-4 0-6 4-4 8l6 10h6L9 8c-1-2 0-3 2-3h8V2z" fill="#E31B23"/><text x="21" y="15" fill="#E31B23" fontSize="10" fontWeight="800">airtel</text></svg></span>
                      <span className="inline-flex h-9 items-center rounded-lg border bg-background px-2"><svg viewBox="0 0 62 22" role="img" aria-label="Togocel T-Money" className="h-5 w-[62px]"><circle cx="10" cy="11" r="8" fill="#E51D2A"/><path d="M6 11h8M10 7v8" stroke="white" strokeWidth="2"/><text x="21" y="15" fill="#E51D2A" fontSize="10" fontWeight="800">T-MONEY</text></svg></span>
                      <span className="inline-flex h-9 items-center rounded-lg border bg-background px-2"><svg viewBox="0 0 66 22" role="img" aria-label="MTN Mobile Money" className="h-5 w-[66px]"><path d="M3 4h15l-3 14H0z" fill="#FFCC00"/><text x="20" y="15" fill="#5B4B00" fontSize="9" fontWeight="800">MTN MoMo</text></svg></span>
                      <span className="inline-flex h-9 items-center rounded-lg border bg-background px-2"><svg viewBox="0 0 62 22" role="img" aria-label="Celtiis Cash" className="h-5 w-[62px]"><path d="M4 4h10l5 7-5 7H4l5-7z" fill="#0B8D64"/><text x="22" y="15" fill="#0B8D64" fontSize="10" fontWeight="800">CELTIIS</text></svg></span>
                    </div>
                  </button>}
                </div>
                {paymentMethod === "fedapay" && <p className="mt-3 text-xs leading-5 text-muted-foreground">Vous serez redirigé vers la page de paiement sécurisée. Les moyens proposés (Visa, Mastercard et opérateurs Mobile Money pris en charge) sont confirmés par FedaPay selon le pays sélectionné. Votre commande n’est marquée payée qu’après confirmation du webhook signé.</p>}
              </section>
            </div>
            <aside className="h-fit rounded-3xl border bg-card p-5 sm:p-6 lg:sticky lg:top-28"><h2 className="text-lg font-semibold">Votre commande</h2><div className="mt-5 max-h-72 space-y-3 overflow-y-auto">{lines.map((line) => <div key={line.product_id} className="flex gap-3"><div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-muted">{line.image?.startsWith("https://") ? <img src={line.image} alt={line.title} className="h-full w-full object-cover" /> : null}</div><div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-medium">{line.title}</p><p className="mt-1 text-xs text-muted-foreground">{line.seller_name} · Qté {line.quantity}</p><p className="mt-1 text-sm font-semibold">{money(Number(line.price) * line.quantity, line.currency)}</p></div></div>)}</div><div className="my-5 border-t" /><div className="space-y-3">{totalsByCurrency.map((total) => <div key={total.currency} className="rounded-xl border p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{total.currency}</p><div className="mt-2 flex justify-between text-sm"><span className="text-muted-foreground">Sous-total</span><strong>{money(total.subtotal, total.currency)}</strong></div><div className="mt-2 flex justify-between text-sm"><span className="text-muted-foreground">Livraison estimée</span><strong>{money(total.shipping, total.currency)}</strong></div><div className="mt-3 flex justify-between border-t pt-3 text-sm"><strong>Total estimé</strong><strong className="text-primary">{money(total.subtotal + total.shipping, total.currency)}</strong></div></div>)}</div>{mixed && <p className="mt-3 text-xs text-destructive">Les devises doivent être identiques pour une commande unique.</p>}<div className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground"><Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> Le montant final est calculé et verrouillé côté serveur, par vendeur.</div><Button type="submit" disabled={busy || loading || mixed || !lines.length || lines.some((line) => line.available === false) || !paymentMethods.includes(paymentMethod)} className="mt-6 h-12 w-full rounded-full">{busy ? "Enregistrement…" : "Confirmer la commande"}</Button><p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" /> {paymentMethod === "fedapay" ? "Confirmation uniquement après webhook signé" : "Pas de débit en ligne · Confirmation contrôlée"}</p></aside>
          </form>}
      </div>
    </MarketplaceCheckoutLayout>
  );
}
