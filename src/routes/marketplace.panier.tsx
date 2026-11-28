import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createMarketplaceFedaPayCheckout, paymentsConfigured } from "@/lib/payments.functions";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { ArrowLeft, Minus, Plus, ShoppingBag, Trash2, Truck, ShieldCheck, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/marketplace/panier")({ head: () => ({ meta: [{ title: "Mon panier — ElooGo Marketplace" }, { name: "robots", content: "noindex" }] }), component: MarketplaceCartPage });
type CartLine = { product_id:string; quantity:number; tenant_id:string|null; seller_id:string|null; title:string; price:number; currency:string; image:string; seller_name:string; seller_slug:string; source_type:string; shipping_fee:number; available_quantity?:number|null; available?:boolean };
const GUEST_CART_KEY = "eloogo_marketplace_guest_cart";
const CHECKOUT_DRAFT_KEY = "eloogo_marketplace_checkout_draft";
const CHECKOUT_IDEMPOTENCY_KEY = "eloogo_marketplace_checkout_idempotency";
function createCheckoutUuid() {
 if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
 const bytes = new Uint8Array(16);
 crypto.getRandomValues(bytes);
 bytes[6] = (bytes[6] & 0x0f) | 0x40;
 bytes[8] = (bytes[8] & 0x3f) | 0x80;
 const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0"));
 return hex.slice(0,4).join("")+"-"+hex.slice(4,6).join("")+"-"+hex.slice(6,8).join("")+"-"+hex.slice(8,10).join("")+"-"+hex.slice(10).join("");
}
function checkoutKey(lines: CartLine[]) {
 const fingerprint = lines.map((line) => line.product_id + ":" + line.quantity).sort().join("|");
 try {
  const saved = JSON.parse(sessionStorage.getItem(CHECKOUT_IDEMPOTENCY_KEY) || "null");
  if (saved?.fingerprint === fingerprint && typeof saved?.key === "string") return saved.key as string;
  const key = createCheckoutUuid();
  sessionStorage.setItem(CHECKOUT_IDEMPOTENCY_KEY, JSON.stringify({ fingerprint, key }));
  return key;
 } catch {
  return createCheckoutUuid();
 }
}
function readGuestCart(): CartLine[] { try { return JSON.parse(localStorage.getItem(GUEST_CART_KEY) || "[]") as CartLine[]; } catch { return []; } }
function writeGuestCart(lines: CartLine[]) { localStorage.setItem(GUEST_CART_KEY, JSON.stringify(lines)); window.dispatchEvent(new CustomEvent("eloogo:cart-updated")); }
const money=(n:number,c:string)=>new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(n)+" "+c;

function MarketplaceCartPage(){
 const navigate=useNavigate(); const startFedaPay=useServerFn(createMarketplaceFedaPayCheckout); const checkPayments=useServerFn(paymentsConfigured); const checkoutLock=useRef(false); const [lines,setLines]=useState<CartLine[]>([]); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [isAuthenticated,setIsAuthenticated]=useState(false); const [updatingId,setUpdatingId]=useState<string|null>(null);
 const [name,setName]=useState(""); const [phone,setPhone]=useState(""); const [email,setEmail]=useState(""); const [address,setAddress]=useState(""); const [city,setCity]=useState(""); const [country,setCountry]=useState("Bénin"); const [note,setNote]=useState("");
 const currency=lines[0]?.currency??"XOF"; const mixed=lines.some(x=>x.currency!==currency);
 const subtotal=useMemo(()=>lines.reduce((s,x)=>s+x.price*x.quantity,0),[lines]); const shippingTotal=useMemo(()=>{const sellers=new Map<string,number>();for(const x of lines)sellers.set(x.seller_id??x.tenant_id??x.seller_slug,Number(x.shipping_fee??0));return [...sellers.values()].reduce((a,b)=>a+b,0);},[lines]);
 async function load(){setLoading(true);try{
  const {data:user}=await supabase.auth.getUser();
  let draft:any=null;try{draft=JSON.parse(sessionStorage.getItem(CHECKOUT_DRAFT_KEY)||"null");}catch{}
  setIsAuthenticated(Boolean(user.user));
  if(draft){setName(draft.name??"");setPhone(draft.phone??"");setEmail(draft.email??user.user?.email??"");setAddress(draft.address??"");setCity(draft.city??"");setCountry(draft.country??"Bénin");setNote(draft.note??"");if(user.user)sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);}
  if(!user.user){setLines(readGuestCart());return;}
  let guest=readGuestCart();
  while(guest.length){
    const item=guest[0];
    const {error}=await (supabase as any).rpc("marketplace_cart_add",{p_product:item.product_id,p_quantity:item.quantity});
    if(error) toast.error(item.title+" n’a pas été ajouté : stock ou disponibilité à vérifier.");
    guest=guest.slice(1);
    writeGuestCart(guest);
  }
  let pending:Array<{productId:string;quantity:number}>=[];try{pending=JSON.parse(sessionStorage.getItem("eloogo_marketplace_pending_cart")||"[]");}catch{}
  if(pending.length){let remaining=[...pending];try{while(remaining.length){const item=remaining[0];const {error:pendingError}=await (supabase as any).rpc("marketplace_cart_add",{p_product:item.productId,p_quantity:item.quantity});if(pendingError)throw pendingError;remaining=remaining.slice(1);sessionStorage.setItem("eloogo_marketplace_pending_cart",JSON.stringify(remaining));}sessionStorage.removeItem("eloogo_marketplace_pending_cart");window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));toast.success("Votre sélection a été ajoutée au panier.");}catch{toast.error("Un produit de votre sélection n’est plus disponible. Vérifiez le panier.");}}
  const {data,error}=await (supabase as any).rpc("marketplace_cart_get");if(error)throw error;setLines((data??[]) as CartLine[]);setEmail(user.user.email??"");
  if(!draft){
    const {data:savedAddress}=await (supabase as any).from("marketplace_buyer_addresses").select("recipient_name,phone,address,city,country").eq("user_id",user.user.id).eq("is_default",true).maybeSingle();
    if(savedAddress){setName(savedAddress.recipient_name??"");setPhone(savedAddress.phone??"");setAddress(savedAddress.address??"");setCity(savedAddress.city??"");setCountry(savedAddress.country??"Bénin");}
  }
 }catch{toast.error("Impossible de charger votre panier.");}finally{setLoading(false);}}
 useEffect(()=>{void load();},[]);
 async function quantity(id:string,q:number){if(updatingId)return;setUpdatingId(id);try{const {data:user}=await supabase.auth.getUser();if(!user.user){const current=readGuestCart();const item=current.find(x=>x.product_id===id);if(q>0&&item){if(item.available===false){toast.error("Ce produit n’est plus disponible.");return;}if(item.available_quantity!=null&&q>item.available_quantity){toast.error("Stock disponible : "+item.available_quantity+" unité(s).");return;}}const next=current.map(x=>x.product_id===id?{...x,quantity:q}:x).filter(x=>x.quantity>0);writeGuestCart(next);setLines(next);return;}const {error}=await (supabase as any).rpc("marketplace_cart_update",{p_product:id,p_quantity:q});if(error)throw error;setLines(prev=>q===0?prev.filter(x=>x.product_id!==id):prev.map(x=>x.product_id===id?{...x,quantity:q}:x));window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));}catch(err){const msg=String((err as any)?.message??"");toast.error(msg.includes("payment_not_configured")?"Le paiement FedaPay est temporairement désactivé. Réessayez plus tard.":msg.includes("insufficient_stock")?"La quantité dépasse le stock disponible.":msg.includes("product_unavailable")?"Ce produit n’est plus disponible.":"Mise à jour impossible. Réessayez.");}finally{setUpdatingId(null);}}
 async function checkout(e:React.FormEvent){
  e.preventDefault();
  if(checkoutLock.current||busy)return;
  if(!name.trim()||!phone.trim()||!address.trim()||!city.trim()){toast.error("Complétez vos coordonnées et l’adresse de livraison.");return;}
  if(mixed){toast.error("Plusieurs devises sont présentes. Séparez les achats par devise.");return;}
  const {data:user}=await supabase.auth.getUser();
  if(!user.user){sessionStorage.setItem(CHECKOUT_DRAFT_KEY,JSON.stringify({name,phone,email,address,city,country,note}));await navigate({to:"/auth",search:{mode:"signin",next:"/marketplace/panier?resume=1"}});return;}
  checkoutLock.current=true;
  setBusy(true);
  try{
    const paymentConfig=await checkPayments();
    if(!paymentConfig.fedapay)throw new Error("payment_not_configured");
    const {data:latest,error:latestError}=await (supabase as any).rpc("marketplace_cart_get");
    if(latestError)throw latestError;
    const latestLines=(latest??[]) as CartLine[];
    if(!latestLines.length){setLines([]);toast.error("Votre panier ne contient plus de produit disponible.");return;}
    const signature=(items:CartLine[])=>JSON.stringify(items.map(x=>[x.product_id,Number(x.quantity),x.price==null?null:Number(x.price),x.currency,Number(x.shipping_fee??0),x.available_quantity??null,Boolean(x.available)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
    if(signature(latestLines)!==signature(lines)){
      setLines(latestLines);
      toast.info("Les prix, stocks ou frais de livraison ont changé. Vérifiez le nouveau récapitulatif puis confirmez à nouveau.");
      return;
    }
    if(latestLines.some(x=>x.price==null||x.available===false||(x.available_quantity!=null&&x.quantity>Number(x.available_quantity)))){
      setLines(latestLines);
      toast.error("Un produit n’est plus disponible dans la quantité demandée. Ajustez votre panier.");
      return;
    }
    const latestCurrency=latestLines[0]?.currency??"XOF";
    if(latestLines.some(x=>x.currency!==latestCurrency)){setLines(latestLines);toast.error("Plusieurs devises sont présentes. Séparez les achats par devise.");return;}
    const idempotencyKey=checkoutKey(latestLines);
    if(latestCurrency!=="XOF"){toast.error("FedaPay Marketplace accepte actuellement les commandes en XOF.");return;}
    const {data,error}=await (supabase as any).rpc("marketplace_checkout_fedapay_idempotent",{
      p_items:latestLines.map(x=>({product_id:x.product_id,quantity:x.quantity})),
      p_name:name,p_phone:phone,p_email:email||null,p_address:{address,city,country},
      p_note:note||null,p_idempotency_key:idempotencyKey,
    });
    if(error)throw error;
    try{sessionStorage.removeItem(CHECKOUT_IDEMPOTENCY_KEY);}catch{}
    setLines([]);
    writeGuestCart([]);
    try{
      const payment=await startFedaPay({data:{orderId:data.order_id,phone,country,email:email||undefined}});
      if(payment.status!=="redirect"||!payment.url)throw new Error("payment_provider_error");
      window.location.assign(payment.url);
    }catch(paymentError){
      toast.error("Commande créée, mais le paiement n’a pas pu être ouvert. Vous pouvez réessayer depuis le suivi de commande.");
      await navigate({to:"/marketplace/commande/$orderId",params:{orderId:data.order_id}});
    }
  }catch(err){
    const msg=String((err as any)?.message??"");
    toast.error(msg.includes("payment_not_configured")?"Le paiement FedaPay est temporairement désactivé. Réessayez plus tard.":msg.includes("insufficient_stock")?"Stock insuffisant pour un produit du panier.":msg.includes("seller_or_currency_invalid")?"Vérifiez la devise et la disponibilité des vendeurs.":msg.includes("price_unavailable")?"Un produit n’a pas de prix valide. Contactez la boutique.":msg.includes("invalid_address")?"Vérifiez l’adresse, la ville et le pays de livraison.":msg.includes("invalid_buyer_email")?"Vérifiez l’adresse e-mail saisie.":msg.includes("buyer_contact_required")?"Vérifiez votre nom et votre numéro de téléphone.":"La commande n’a pas pu être créée. Vous pouvez réessayer sans créer de doublon.");
  }finally{checkoutLock.current=false;setBusy(false);}
 }
 return <main className="marketplace-shell  min-h-screen bg-background px-4 py-8 text-foreground sm:py-12"><MarketplaceHeader /><div className="mx-auto max-w-6xl"><Link to="/marketplace" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4"/>Continuer mes achats</Link><div className="mt-6 grid gap-8 lg:grid-cols-[1fr_390px]"><section><div className="flex items-end justify-between"><div><p className="text-sm font-medium text-primary">Votre sélection</p><h1 className="mt-1 text-3xl font-semibold">Mon panier</h1></div><span className="text-sm text-muted-foreground">{lines.reduce((sum,x)=>sum+x.quantity,0)} article(s)</span></div>
 {loading?<div className="mt-8 rounded-2xl border p-8 text-center text-sm text-muted-foreground">Chargement du panier…</div>:lines.length===0?<div className="mt-8 rounded-2xl border bg-card p-10 text-center"><ShoppingBag className="mx-auto h-10 w-10 text-primary"/><h2 className="mt-4 text-lg font-semibold">Votre panier est vide</h2><p className="mt-2 text-sm text-muted-foreground">Parcourez les boutiques pour trouver votre prochain coup de cœur.</p><Button asChild className="mt-6 rounded-full"><Link to="/marketplace">Explorer les produits</Link></Button></div>:<div className="mt-6 space-y-3">{lines.map(x=><article key={x.product_id} className="flex gap-3 rounded-2xl border bg-card p-3 sm:gap-5 sm:p-4"><div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-muted sm:h-28 sm:w-28">{(x.image?.startsWith("https://")||x.image?.startsWith("/api/public/media/"))?<img src={x.image.startsWith("https://")?x.image:x.image.startsWith("/api/public/media/")?"https://eloogo.app"+x.image:""} alt={x.title} className="h-full w-full object-cover"/>:<div className="grid h-full place-items-center"><ShoppingBag className="h-7 w-7 text-primary/50"/></div>}</div><div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{x.seller_name}</p><h3 className="mt-1 line-clamp-2 text-sm font-semibold">{x.title}</h3><p className="mt-2 font-semibold text-primary">{money(x.price,x.currency)}</p>{x.available_quantity!=null&&<p className="mt-1 text-[11px] text-muted-foreground">{x.available_quantity} unité(s) disponible(s)</p>}{x.available===false&&<p className="mt-1 text-[11px] font-medium text-destructive">Stock indisponible</p>}<div className="mt-3 flex items-center justify-between"><div className="flex items-center gap-2"><Button variant="outline" size="icon" className="h-8 w-8 rounded-full" disabled={updatingId===x.product_id} onClick={()=>void quantity(x.product_id,x.quantity-1)}><Minus className="h-3 w-3"/></Button><span className="w-5 text-center text-sm tabular-nums">{x.quantity}</span><Button variant="outline" size="icon" className="h-8 w-8 rounded-full" disabled={x.quantity>=99||updatingId===x.product_id||x.available===false||(x.available_quantity!=null&&x.quantity>=x.available_quantity)} onClick={()=>void quantity(x.product_id,x.quantity+1)}><Plus className="h-3 w-3"/></Button></div><Button variant="ghost" size="sm" className="text-destructive" disabled={updatingId===x.product_id} onClick={()=>void quantity(x.product_id,0)}><Trash2 className="mr-1 h-4 w-4"/>Retirer</Button></div></div></article>)}</div>}
 </section><aside className="marketplace-cart-summary h-fit rounded-2xl border bg-card p-5 sm:p-6"><h2 className="text-lg font-semibold">Récapitulatif</h2><div className="mt-5 flex justify-between text-sm"><span className="text-muted-foreground">Sous-total</span><strong>{money(subtotal,currency)}</strong></div><div className="mt-3 flex justify-between text-sm"><span className="text-muted-foreground">Livraison</span><strong>{isAuthenticated?money(shippingTotal,currency):"À confirmer"}</strong></div><div className="my-5 border-t"/><div className="flex justify-between text-base"><strong>Total estimé</strong><strong className="text-primary">{money(subtotal+(isAuthenticated?shippingTotal:0),currency)}{!isAuthenticated&&<span className="ml-1 text-xs font-normal text-muted-foreground">+ livraison à confirmer</span>}</strong></div>{mixed&&<p className="mt-3 text-sm text-destructive">Plusieurs devises détectées : faites des paniers séparés.</p>}
 <section className="mb-5 rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/[0.08] via-card to-card p-4 shadow-sm sm:p-5"><div className="flex items-center gap-3"><div className="grid h-12 w-16 shrink-0 place-items-center rounded-xl border bg-white p-2"><PaymentLogo method="fedapay" className="h-9 w-12" /></div><div className="min-w-0 flex-1"><p className="font-semibold">Paiement sécurisé</p><p className="text-xs text-muted-foreground">FedaPay · Mobile Money et moyens disponibles</p></div><span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">Disponible</span></div><p className="mt-3 text-xs leading-5 text-muted-foreground">Vous serez redirigé vers FedaPay pour autoriser le paiement. ElooGo confirme la commande uniquement après validation sécurisée.</p></section><form onSubmit={checkout} className="mt-6 space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Livraison & contact</h3>{isAuthenticated&&<Link to="/marketplace/compte" className="text-xs font-semibold text-primary underline">Gérer mes adresses</Link>}</div>{!isAuthenticated&&<p className="rounded-xl bg-muted/60 p-3 text-xs leading-5 text-muted-foreground">Vous pouvez préparer votre panier sans compte. La connexion sera demandée uniquement pour confirmer la commande.</p>}<div className="space-y-1.5"><Label>Nom complet</Label><Input required value={name} onChange={e=>setName(e.target.value)} placeholder="Votre nom"/></div><div className="space-y-1.5"><Label>Téléphone</Label><Input required value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+229…"/></div><div className="space-y-1.5"><Label>E-mail (facultatif)</Label><Input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="vous@exemple.com"/></div><div className="space-y-1.5"><Label>Adresse de livraison</Label><Input required value={address} onChange={e=>setAddress(e.target.value)} placeholder="Quartier, rue, repère…"/></div><div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label>Ville</Label><Input required value={city} onChange={e=>setCity(e.target.value)} placeholder="Cotonou"/></div><div className="space-y-1.5"><Label>Pays</Label><Input required value={country} onChange={e=>setCountry(e.target.value)}/></div></div><div className="space-y-1.5"><Label>Instructions (facultatif)</Label><Textarea value={note} onChange={e=>setNote(e.target.value)} rows={2} placeholder="Précisions pour le livreur…"/></div><div className="rounded-xl bg-muted/60 p-3 text-xs leading-5 text-muted-foreground"><Truck className="mr-1 inline h-4 w-4 text-primary"/> Les frais sont calculés par boutique. <ShieldCheck className="ml-2 mr-1 inline h-4 w-4 text-primary"/> Paiement sécurisé par FedaPay : Mobile Money et moyens disponibles selon votre opérateur.</div><Button type="submit" disabled={loading||busy||lines.length===0||mixed} className="h-12 w-full rounded-full">{busy?"Préparation du paiement…":isAuthenticated?"Payer avec FedaPay":"Se connecter pour payer"}</Button></form></aside></div></div><MarketplaceFooter /></main>;
}
