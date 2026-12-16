import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Outlet, useLocation } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, BadgeCheck, Heart, Search, ShoppingBag, ShoppingCart, Sparkles, Store, Truck, ShieldCheck, Zap, Pause, Play, Smartphone, Shirt, Gem, Flower2, Refrigerator, Apple, Baby, Dumbbell, CarFront, BookOpen, BriefcaseBusiness, Hammer, PawPrint, Stethoscope, Luggage, Palette, Factory, Handshake, Building2, Guitar, Camera, Headphones, Gamepad2, Sofa, Lamp, Watch, Glasses, Footprints, Backpack, Utensils, Bike, Plane, GraduationCap, Wrench, Sun, Leaf, Dog, Cat, Bird, Fish, Flower } from "lucide-react";
import { marketplaceGuestToken } from "@/modules/marketplace/guest";
import { toast } from "sonner";

type LiveProduct = {
  id:string; slug:string; title:string; description:string; brand:string|null; product_type?:"physical"|"digital"; currency:string;
  price_minor:number; compare_at_price_minor:number|null; condition:string; category_id:string;
  variants:Array<{id:string;sku:string;title:string;price_minor:number|null;active:boolean;inventory?:{quantity_available:number;quantity_reserved:number}|null}>;
  media?:Array<{url:string|null;alt_text:string;media_type:string}>;
  store:{name:string;slug:string;country_code:string};
};
type CardProduct = {
  id:string; slug:string; title:string; brand:string; categorySlug:string; categoryName:string;
  currency:string; priceMinor:number; compareAtPriceMinor:number|null; image:string|null;
  storeName:string; storeSlug:string; badge:string; live:LiveProduct;
};
const money=(amount:number,currency:string)=>{const d=new Intl.NumberFormat("fr-FR",{style:"currency",currency}).resolvedOptions().maximumFractionDigits;return new Intl.NumberFormat("fr-FR",{style:"currency",currency}).format(amount/(10**d));};
function guestCredential(){return marketplaceGuestToken();}
function categoryImageUrl(category:{image_url?:string|null}){return category.image_url||null;}
function recoverCategoryImage(event:React.SyntheticEvent<HTMLImageElement>){event.currentTarget.style.display="none";}
type CategoryVisual={id:string;slug:string;name_fr?:string;name_en?:string};
const categoryVisualRules:Array<[RegExp,any]>=[
 [/sofa|canap|salon|meuble|mobilier|maison|literie|matelas|decoration|lampe|luminaire|table|chaise|rideau|cuisine|vaisselle|rangement|jardin/,Sofa],
 [/smartphone|telephone|mobile|ordinateur|laptop|informatique|tablette|reseau|stockage|composant|electronique|gaming|console|connect|batterie|camera|photo|video|audio|casque/,Smartphone],
 [/vetement|mode|robe|chemise|pantalon|chaussure|sneaker|sac|maroquinerie|lunette|accessoire|textile|traditionnelle|sous-vetement/,Shirt],
 [/bijou|montre|horlog|perle|pierre|gemme|joaillerie/,Gem],
 [/beaute|parfum|maquillage|cosmetique|soin|cheveux|hygiene|spa/,Flower2],
 [/refriger|congel|climatisation|ventilation|chauffage|electromenager|aspirateur|lave|four|micro-onde/,Refrigerator],
 [/aliment|epicerie|fruit|legume|boisson|cafe|the|boulangerie|patisserie|restaurant/,Apple],
 [/bebe|enfant|jouet|puericulture|maternite|poussette|eveil|scolaire/,Baby],
 [/sport|fitness|musculation|football|basket|velo|cyclisme|outdoor|camping|randonnee/,Dumbbell],
 [/auto|automobile|moto|scooter|pneu|roue|vehicule|voiture|mobilite|conducteur/,CarFront],
 [/livre|papeterie|magazine|presse|edition|e-book|scolaire|fourniture/,BookOpen],
 [/bureau|professionnel|entreprise|administratif|imprimante/,BriefcaseBusiness],
 [/bricolage|outil|construction|chantier|quincaillerie|plomberie|electricite|materiel/,Hammer],
 [/chien|chat|animal|oiseau|poisson|aquarium|elevage|veterinaire/,PawPrint],
 [/sante|medical|pharmacie|diagnostic|orthoped|dentaire/,Stethoscope],
 [/voyage|valise|bagage|sac-a-dos|tourisme|aventure/,Luggage],
 [/art|artisan|peinture|tableau|sculpture|ceramique|poterie|bois|creation|craft/,Palette],
 [/industrie|machine|equipement|manutention|energie|solaire|emballage|agricole/,Factory],
 [/service|prestation|formation|cours|evenement|reparation|maintenance|transport|logistique|numerique/,Handshake],
 [/immobilier|habitat|terrain|appartement|construction/,Building2],
 [/musique|instrument|guitare|piano|batterie|percussion|sonorisation|studio|dj/,Guitar],
 [/collection|antiquite|rare|occasion|vintage|objet/,Watch],
 [/outillage|atelier/,Wrench],
 [/solaire|energie/,Sun],
 [/plante|fleur|agriculture/,Leaf],
 [/lunette|optique/,Glasses],
 [/chaussure|basket|sneaker/,Footprints],
 [/sac|bagage|maroquinerie/,Backpack],
 [/cuisine|restauration/,Utensils],
 [/velo|cyclisme/,Bike],
 [/avion|voyage|tourisme/,Plane],
 [/formation|cours|education/,GraduationCap],
 [/photo|video|camera/,Camera],
 [/audio|casque|son/,Headphones],
 [/jeu|gaming|console/,Gamepad2],
 [/lampe|luminaire|eclairage/,Lamp],
 [/chien/,Dog],[/chat/,Cat],[/oiseau/,Bird],[/poisson|aquarium/,Fish],[/fleur|plante/,Flower]
];
function categoryVisual(category:CategoryVisual){const key=(category.slug+" "+(category.name_fr||"")+" "+(category.name_en||"")).toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"");const Icon=categoryVisualRules.find(([pattern])=>pattern.test(key))?.[1]||Sparkles;let hash=0;for(let i=0;i<category.slug.length;i++)hash=(hash*31+category.slug.charCodeAt(i))>>>0;const palettes=[["#f3e8dc","#d9b99a","#76543e"],["#e7e9ef","#b9c2d5","#3d4c66"],["#f2e7eb","#d8b4c0","#74435a"],["#e9eee8","#b9cdbb","#496c53"],["#eee9df","#d2c3a5","#756348"],["#e9e6f2","#c4b9df","#594c79"]];const [bg,orb,ink]=palettes[hash%palettes.length];return {Icon,bg,orb,ink};}
function CategoryArtwork({category,className=""}:{category:CategoryVisual;className?:string}){const {Icon,bg,orb,ink}=categoryVisual(category);return <span className={"marketplace-category-art "+className} aria-hidden="true" style={{background:"linear-gradient(145deg,"+bg+" 0%,#fff 100%)"}}><span className="marketplace-category-art-orb" style={{background:orb}}/><span className="marketplace-category-art-ring"/><Icon className="marketplace-category-art-icon" style={{color:ink}} strokeWidth={1.25}/><span className="marketplace-category-art-shine"/></span>;}

const holidayCollections=[
 {title:"Cuisine & cuisson",kicker:"Les plaisirs à partager",slug:"kitchenware-cookware",description:"Les essentiels des repas de fête"},
 {title:"Jouets éducatifs",kicker:"La magie des enfants",slug:"educational-toys",description:"Des surprises qui font briller les yeux"},
 {title:"Rangement & organisation",kicker:"Une maison bien pensée",slug:"home-storage",description:"Des espaces harmonieux au quotidien"},
 {title:"Art de la table",kicker:"Les belles tablées",slug:"tableware-serving",description:"Recevez avec élégance"},
 {title:"Beauté & parfums",kicker:"Le cadeau raffiné",slug:"beauty-fragrance",description:"Des essentiels à glisser sous le sapin"},
 {title:"Petit électroménager",kicker:"Le quotidien en mieux",slug:"small-appliances",description:"Des équipements utiles à offrir"},
 {title:"Connectivité & Wi-Fi",kicker:"La surprise moderne",slug:"connectivity-devices",description:"Des idées utiles et connectées"},
 {title:"Sport & mobilité",kicker:"Pour les passionnés",slug:"sports-mobility",description:"L'énergie des bonnes résolutions"}
];

function MarketplaceHomePage(){
 const holidayRailRef=useRef<HTMLDivElement|null>(null),holidayPauseRef=useRef(false),holidayManualPauseRef=useRef(false),holidayResumeRef=useRef<number|undefined>(undefined);
 const [holidayPaused,setHolidayPaused]=useState(false);
 useEffect(()=>{let frame=0;const step=()=>{const rail=holidayRailRef.current;if(rail&&!holidayPauseRef.current&&rail.scrollWidth>rail.clientWidth+8){rail.scrollLeft+=.42;const loopWidth=rail.scrollWidth/2;if(loopWidth>0&&rail.scrollLeft>=loopWidth)rail.scrollLeft-=loopWidth;}frame=window.requestAnimationFrame(step);};frame=window.requestAnimationFrame(step);return()=>window.cancelAnimationFrame(frame);},[]);
 function pauseHoliday(){holidayPauseRef.current=true;if(holidayResumeRef.current!==undefined)window.clearTimeout(holidayResumeRef.current);}
 function resumeHoliday(){if(holidayResumeRef.current!==undefined)window.clearTimeout(holidayResumeRef.current);holidayResumeRef.current=window.setTimeout(()=>{if(!holidayManualPauseRef.current)holidayPauseRef.current=false;},2200);}

 const [live,setLive]=useState<LiveProduct[]>([]),[query,setQuery]=useState(()=>typeof window!=="undefined"?new URLSearchParams(window.location.search).get("q")||"":"");
 const [categories,setCategories]=useState<Array<{id:string;parent_id:string|null;slug:string;name_fr?:string;name_en?:string;description_fr?:string;sort_order?:number;image_url?:string|null}>>([]),[favorites,setFavorites]=useState<string[]>([]),[cartCount,setCartCount]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(""),[adding,setAdding]=useState<string|null>(null);
 useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem("eloogo_marketplace_favorites")||"[]");if(Array.isArray(saved))setFavorites(saved.filter((x):x is string=>typeof x==="string"));}catch{}const syncCart=(event:Event)=>{const detail=(event as CustomEvent<{count:number}>).detail;if(typeof detail?.count==="number")setCartCount(detail.count);};window.addEventListener("eloogo:marketplace-cart-updated",syncCart);let alive=true;void fetch("/api/marketplace/cart",{headers:{"x-marketplace-guest-token":guestCredential()}}).then(r=>r.ok?r.json():null).then(d=>{if(alive&&Array.isArray(d?.items))setCartCount(d.items.reduce((n:number,item:any)=>n+Number(item.quantity||0),0));}).catch(()=>{});void Promise.all([fetch("/api/marketplace/products?limit=48").then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"Catalogue indisponible");return d;}),fetch("/api/marketplace/categories").then(async r=>{const d=await r.json();if(!r.ok)throw new Error("Catégories indisponibles");return d;})]).then(([products,cats])=>{if(alive){setLive(Array.isArray(products.items)?products.items:[]);setCategories(Array.isArray(cats.items)?cats.items:[]);}}).catch(()=>{if(alive)setError("Le catalogue est momentanément indisponible. Réessayez dans quelques instants.");}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;window.removeEventListener("eloogo:marketplace-cart-updated",syncCart);};},[]);
 const liveCards:CardProduct[]=live.map(p=>{const category=categories.find(c=>c.id===p.category_id);return {id:p.id,slug:p.slug,title:p.title,brand:p.brand||p.store?.name||"Boutique ElooGo",categorySlug:category?.slug||"",categoryName:category?.name_fr||"",currency:p.currency,priceMinor:p.price_minor,compareAtPriceMinor:p.compare_at_price_minor,image:p.media?.find(m=>m.media_type==="image"&&m.url)?.url||null,storeName:p.store?.name||"Boutique",storeSlug:p.store?.slug||"",badge:p.product_type==="digital"?"Téléchargement":"Disponible",live:p};});
 const all=liveCards;
 const parentCategories=useMemo(()=>categories.filter(c=>!c.parent_id).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)),[categories]);
 const holidayImageBySlug=useMemo(()=>new Map(categories.map(c=>[c.slug,c.image_url||null])),[categories]);
 const childrenByParent=useMemo(()=>categories.reduce((map,c)=>{if(c.parent_id){const list=map.get(c.parent_id)||[];list.push(c);map.set(c.parent_id,list);}return map;},new Map<string,typeof categories>()),[categories]);

 const visible=useMemo(()=>all.filter(p=>!query.trim()||[p.title,p.brand,p.categoryName,p.storeName].join(" ").toLowerCase().includes(query.trim().toLowerCase())),[all,query]);
 function toggleFavorite(id:string){setFavorites(old=>{const next=old.includes(id)?old.filter(x=>x!==id):[...old,id];try{localStorage.setItem("eloogo_marketplace_favorites",JSON.stringify(next));}catch{}return next;});}
 async function addToCart(p:CardProduct){if(!p.live)return;if(!p.live.variants?.length){toast.error("Ce produit ne possède pas de variante disponible.");return;}const variant=p.live.variants.find(v=>v.active&&(p.live.product_type==="digital"||((v.inventory?.quantity_available??0)-(v.inventory?.quantity_reserved??0))>0));if(!variant){toast.error("Ce produit n'est pas disponible actuellement.");return;}setAdding(p.id);try{const currentCart=await fetch("/api/marketplace/cart",{headers:{"x-marketplace-guest-token":guestCredential()}}).then(r=>r.ok?r.json():null);const currentItem=Array.isArray(currentCart?.items)?currentCart.items.find((item:any)=>item.variantId===variant.id):null;const nextQuantity=Number(currentItem?.quantity||0)+1;const r=await fetch("/api/marketplace/cart/items",{method:"PUT",headers:{"content-type":"application/json","x-marketplace-guest-token":guestCredential()},body:JSON.stringify({variantId:variant.id,quantity:nextQuantity,currency:p.currency})});const d=await r.json();if(!r.ok)throw new Error(d.error||"CART_UPDATE_FAILED");const cart=await fetch("/api/marketplace/cart",{headers:{"x-marketplace-guest-token":guestCredential()}}).then(r=>r.ok?r.json():null);if(Array.isArray(cart?.items)){const count=cart.items.reduce((n:number,item:any)=>n+Number(item.quantity||0),0);setCartCount(count);window.dispatchEvent(new CustomEvent("eloogo:marketplace-cart-updated",{detail:{count}}));}toast.success("Produit ajouté au panier.", { description: p.title, duration: 3200 });}catch{toast.error("Ajout impossible.", { description: "Vérifiez la disponibilité du produit puis réessayez." });}finally{setAdding(null);}}
 return <main className="marketplace-shell marketplace-home min-h-screen">
  <div className="marketplace-announcement"><div className="mx-auto flex max-w-[1440px] items-center justify-center gap-2 px-4 py-2 text-center text-[11px] font-semibold tracking-wide sm:text-xs"><Sparkles className="h-3.5 w-3.5 text-pink-300"/>Une nouvelle expérience shopping signée ElooGo <span className="hidden sm:inline">·</span><a href="/marketplace/sell" className="hidden underline underline-offset-2 sm:inline">Ouvrir ma boutique <ArrowUpRight className="ml-1 inline h-3 w-3"/></a></div></div>
  <header className="marketplace-global-header sticky top-0 z-40 border-b">
   <div className="marketplace-global-header-main mx-auto flex max-w-[1440px] items-center gap-4 px-4 sm:px-6 lg:px-8">
    <a href="/marketplace" className="marketplace-brand flex shrink-0 items-center gap-2.5" aria-label="ElooGo Marketplace accueil"><span className="marketplace-logo-mark grid h-10 w-10 place-items-center rounded-2xl text-lg font-black">E</span><span className="leading-tight"><span className="marketplace-logo-word block text-lg font-extrabold tracking-tight">ElooGo</span><span className="block text-[9px] font-bold uppercase tracking-[.24em] text-primary">Marketplace</span></span></a>
    <form className="marketplace-global-search mx-auto hidden w-full max-w-2xl items-center rounded-full px-4 md:flex" onSubmit={e=>{e.preventDefault();document.getElementById("marketplace-products")?.scrollIntoView({behavior:"smooth"});}}><Search className="h-4 w-4 shrink-0 text-muted-foreground"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Que recherchez-vous aujourd'hui ?" aria-label="Rechercher des produits" className="h-11 w-full bg-transparent px-3 text-sm outline-none"/>{query&&<button type="button" onClick={()=>setQuery("")} className="rounded-full px-2 text-xs text-muted-foreground">Effacer</button>}<button className="rounded-full px-5 py-2 text-xs font-bold">Rechercher</button></form>
    <nav className="marketplace-global-actions ml-auto flex shrink-0 items-center gap-1 sm:gap-2"><a href="/marketplace/orders/" className="marketplace-header-link hidden items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold sm:flex"><ShoppingBag className="h-4 w-4"/>Commandes</a><a href="/marketplace/favorites" className="marketplace-header-link relative flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-semibold" aria-label="Mes favoris"><Heart className="h-5 w-5"/><span className="hidden lg:inline">Favoris</span>{favorites.length>0&&<span className="marketplace-count-badge absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[9px] font-black">{favorites.length}</span>}</a><a href="/marketplace/cart" className="marketplace-cart-link relative grid h-10 w-10 place-items-center rounded-full border border-border text-foreground transition hover:bg-muted" aria-label={"Panier, "+cartCount+" article(s)"}><ShoppingCart className="h-[21px] w-[21px]" strokeWidth={1.8}/>{cartCount>0&&<span className="marketplace-count-badge absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-black">{cartCount}</span>}</a></nav>
   </div>
   <div className="border-t border-border/70 px-4 py-2 md:hidden"><form className="marketplace-global-search mx-auto flex max-w-3xl items-center rounded-full px-3" onSubmit={e=>{e.preventDefault();document.getElementById("marketplace-products")?.scrollIntoView({behavior:"smooth"});}}><Search className="h-4 w-4 text-muted-foreground"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Rechercher un produit…" aria-label="Rechercher des produits" className="h-10 w-full bg-transparent px-2 text-sm outline-none"/><button className="px-2 text-xs font-bold">OK</button></form></div>
  </header>
  <nav className="marketplace-category-nav sticky top-[64px] z-30 hidden overflow-x-auto border-b md:block"><div className="mx-auto flex max-w-[1440px] items-center justify-center gap-7 px-6">{parentCategories.map(c=><a key={c.id} href={"/marketplace/categories/"+c.slug} className="whitespace-nowrap border-b-2 border-transparent py-3 text-xs font-semibold text-muted-foreground transition hover:text-primary">{c.name_fr||c.name_en||c.slug}</a>)}<a href="/marketplace/sell" className="whitespace-nowrap py-3 text-xs font-bold text-primary">Devenir vendeur <ArrowUpRight className="inline h-3 w-3"/></a></div></nav>
  <section className="marketplace-editorial-hero relative isolate overflow-hidden">
   <div className="marketplace-editorial-grain" aria-hidden="true"/>
   <div className="mx-auto grid max-w-[1480px] items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[.92fr_1.08fr] lg:gap-8 lg:px-14 lg:py-20">
    <div className="marketplace-editorial-copy relative z-10 max-w-2xl">
     <p className="marketplace-editorial-kicker"><span/> LE GOÛT DES BELLES DÉCOUVERTES</p>
     <h1>Le commerce<br/>a <em>du style.</em></h1>
     <p className="marketplace-editorial-lead">Des boutiques inspirantes, des trouvailles singulières et les essentiels du quotidien. Tout un monde à découvrir, avec ElooGo.</p>
     <div className="mt-8 flex flex-wrap items-center gap-3"><a href="#marketplace-products" className="marketplace-editorial-cta">Explorer la marketplace <ArrowRight className="h-4 w-4"/></a><a href="/marketplace/sell" className="marketplace-editorial-secondary">Je suis vendeur <ArrowUpRight className="h-4 w-4"/></a></div>
     <div className="marketplace-editorial-proof"><span><ShieldCheck/> Des boutiques encadrées</span><i/><span><ShoppingBag/> Un panier simple et sécurisé</span></div>
    </div>
    <div className="marketplace-editorial-visual" aria-label="Univers ElooGo Marketplace">
     <div className="marketplace-editorial-photo marketplace-editorial-photo-main"><img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1400&q=90" alt="Une boutique contemporaine et inspirante" fetchPriority="high"/><span>LE STYLE AU QUOTIDIEN</span></div>
     <div className="marketplace-editorial-photo marketplace-editorial-photo-top"><img src="https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=700&q=85" alt="Sneakers et accessoires" loading="eager"/><span>MODE</span></div>
     <div className="marketplace-editorial-photo marketplace-editorial-photo-bottom"><img src="https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?auto=format&fit=crop&w=700&q=85" alt="Soin et beauté" loading="eager"/><span>BEAUTÉ</span></div>
     <div className="marketplace-editorial-stamp"><Sparkles/><strong>Choisir<br/>autrement.</strong><small>La sélection ElooGo</small></div>
    </div>
   </div>
  </section>
  <section className="mx-auto grid max-w-[1440px] grid-cols-1 gap-3 px-4 py-7 sm:grid-cols-3 sm:px-6 lg:px-8"><div className="marketplace-benefit"><ShieldCheck/><div><strong>Un environnement encadré</strong><span>Les vendeurs sont soumis à vérification.</span></div></div><div className="marketplace-benefit"><Zap/><div><strong>Une expérience fluide</strong><span>Recherche, favoris et panier réunis.</span></div></div><div className="marketplace-benefit"><Truck/><div><strong>Un parcours de commande préparé</strong><span>Suivi et retours accessibles dès l’ouverture commerciale.</span></div></div></section>
  <section className="marketplace-discovery mx-auto max-w-[1480px] px-4 pb-8 pt-12 sm:px-8 lg:px-14">
   <div className="marketplace-section-heading"><div><p className="marketplace-editorial-kicker">À EXPLORER</p><h2>Des univers, mille envies.</h2><p>Parcourez les catégories et laissez-vous inspirer.</p></div><a href="#marketplace-univers">Tous les univers <ArrowUpRight className="h-4 w-4"/></a></div>
   <div className="marketplace-discovery-rail">{parentCategories.slice(0,8).map((category,index)=><a key={category.id} href={"/marketplace/categories/"+category.slug} className="marketplace-discovery-card" style={{"--discovery-index":index} as React.CSSProperties}><span className="marketplace-discovery-art">{category.image_url?<img src={category.image_url} alt="" loading="lazy" onError={recoverCategoryImage}/>:<CategoryArtwork category={category}/>}</span><span className="marketplace-discovery-label">{category.name_fr||category.name_en||category.slug}<ArrowUpRight className="h-4 w-4"/></span></a>)}</div>
  </section>
  <section id="marketplace-univers" className="marketplace-universe-directory mx-auto max-w-[1440px] scroll-mt-28 px-4 pb-12 pt-8 sm:px-6 lg:px-8">
   <div className="mb-5"><h2 className="text-xl font-bold tracking-tight text-[#281f29] sm:text-2xl">Catégories</h2></div>
   <div className="space-y-6 sm:space-y-8">{parentCategories.map(parent=>{const children=(childrenByParent.get(parent.id)||[]).sort((a,b)=>(a.sort_order||0)-(b.sort_order||0));const popular=children.slice(0,4);return <section key={parent.id} className="marketplace-universe-panel overflow-hidden rounded-2xl border border-[#ebe3eb] bg-white">
    <div className="flex items-center justify-between gap-3 border-b border-[#f0eaf0] px-4 py-3 sm:px-5">
     <a href={"/marketplace/categories/"+parent.slug} className="flex min-w-0 items-center gap-3 text-sm font-bold text-[#281f29] sm:text-base"><CategoryArtwork category={parent} className="marketplace-parent-category-art"/><span>{parent.name_fr||parent.name_en||parent.slug}</span></a>
     <a href={"/marketplace/categories/"+parent.slug} aria-label={"Voir toutes les sous-catégories de "+(parent.name_fr||parent.name_en||parent.slug)} className="shrink-0 text-xs font-semibold text-[#6d234d]">Tout voir <ArrowUpRight className="ml-1 inline h-3.5 w-3.5"/></a>
    </div>
    <div className="grid grid-cols-2 gap-x-3 gap-y-4 p-3 sm:grid-cols-4 sm:gap-4 sm:p-4">{popular.map(child=><a key={child.id} href={"/marketplace/categories/"+child.slug} className="marketplace-subcategory-item group min-w-0"><span className="marketplace-subcategory-tile relative block aspect-square overflow-hidden rounded-xl bg-[#f2edf1]">{child.image_url?<img src={child.image_url} alt={child.name_fr||child.name_en||child.slug} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" onError={recoverCategoryImage}/>:<CategoryArtwork category={child} className="h-full w-full transition duration-500 group-hover:scale-105"/>}</span><span className="mt-2 block text-center text-xs font-semibold leading-snug text-[#332633] sm:text-sm">{child.name_fr||child.name_en||child.slug}</span></a>)}</div>
   </section>})}</div>
  </section>
  <section id="marketplace-products" className="mx-auto max-w-[1440px] scroll-mt-32 px-4 pb-16 pt-8 sm:px-6 lg:px-8"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="marketplace-eyebrow">La sélection ElooGo</p><h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{query?"Résultats de recherche":"Des trouvailles qui font la différence"}</h2><p className="mt-2 text-sm text-muted-foreground">{loading?"Chargement du catalogue…":visible.length+" article(s) à découvrir"}</p></div></div>
   {error&&<p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
   {loading?<div role="status" aria-live="polite" className="mt-10 flex min-h-44 flex-col items-center justify-center gap-3 text-sm font-semibold text-muted-foreground"><span className="marketplace-loading-spinner" aria-hidden="true"/><span>Chargement des produits…</span><span className="text-xs font-normal">Nous préparons votre sélection</span></div>:visible.length===0?<div className="mt-7 rounded-3xl border border-dashed border-border bg-card p-12 text-center"><Search className="mx-auto h-8 w-8 text-muted-foreground"/><h3 className="mt-3 font-bold">{query?"Aucun résultat trouvé":"Les premières boutiques arrivent bientôt"}</h3><p className="mt-1 text-sm text-muted-foreground">{query?"Essayez un autre terme de recherche.":"Les produits publiés par les vendeurs apparaîtront ici."}</p><button onClick={()=>setQuery("")} className="mt-4 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground">Effacer la recherche</button></div>:<div className="marketplace-product-grid mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">{visible.map((p,i)=><article key={p.id} className="marketplace-product-card group overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-[0_2px_12px_rgba(20,20,20,.045)] transition duration-300 hover:-translate-y-1 hover:shadow-lg" style={{"--card-index":i} as React.CSSProperties}><a href={"/marketplace/products/"+encodeURIComponent(p.slug)} className="block"><div className="marketplace-product-image relative aspect-square overflow-hidden bg-muted">{p.image?<img src={p.image} alt={p.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"/>:<span className="grid h-full w-full place-items-center text-muted-foreground"><ShoppingBag className="h-9 w-9"/></span>}<span className="marketplace-product-badge absolute left-3 top-3 rounded-full px-3 py-1.5 text-[9px] font-extrabold uppercase tracking-wider">{p.badge}</span></div><div className="marketplace-product-information p-3 sm:p-4"><p className="truncate text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">{p.brand}</p><h3 className="mt-1.5 line-clamp-2 min-h-10 text-sm font-bold leading-5">{p.title}</h3><div className="mt-3 flex flex-wrap items-baseline gap-2"><strong className="text-sm font-extrabold text-primary sm:text-base">{money(p.priceMinor,p.currency)}</strong>{p.compareAtPriceMinor&&<span className="text-xs text-muted-foreground line-through">{money(p.compareAtPriceMinor,p.currency)}</span>}</div><p className="mt-2 text-[10px] text-muted-foreground">{p.storeName}</p></div></a><div className="flex items-center gap-2 border-t border-border/70 p-2.5"><a href={"/marketplace/stores/"+encodeURIComponent(p.storeSlug)} className="grid h-9 w-9 place-items-center rounded-xl border border-border text-muted-foreground hover:text-primary" aria-label={"Voir "+p.storeName}><Store className="h-4 w-4"/></a><button onClick={()=>void addToCart(p)} disabled={adding===p.id} className="marketplace-add-button flex h-9 min-w-0 flex-1 items-center justify-center rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground disabled:opacity-50"><span>{adding===p.id?"Ajout…":p.live.product_type==="digital"?"Acheter ce contenu":"Ajouter au panier"}</span></button><button onClick={()=>toggleFavorite(p.id)} aria-label="Ajouter aux favoris" aria-pressed={favorites.includes(p.id)} className={"grid h-9 w-9 place-items-center rounded-xl border border-border "+(favorites.includes(p.id)?"text-primary":"text-muted-foreground")}><Heart className={"h-4 w-4 "+(favorites.includes(p.id)?"fill-current":"")}/></button></div></article>)}</div>}
  </section>
  <section className="marketplace-seller-cta mx-4 mb-16 overflow-hidden rounded-[2rem] sm:mx-6 lg:mx-auto lg:max-w-[1392px]"><div className="relative grid gap-6 px-6 py-10 sm:px-10 lg:grid-cols-[1fr_auto] lg:items-center lg:px-14"><div><p className="text-[10px] font-extrabold uppercase tracking-[.22em] text-white/65">Vous avez une marque ou une boutique ?</p><h2 className="mt-3 max-w-2xl text-2xl font-extrabold leading-tight text-white sm:text-4xl">Votre prochain chapitre commercial commence ici.</h2><p className="mt-3 max-w-xl text-sm leading-6 text-white/75">Présentez votre catalogue et préparez votre boutique pour l'ouverture de votre marché.</p></div><a href="/marketplace/sell" className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-extrabold text-primary transition hover:-translate-y-1">Devenir vendeur <ArrowUpRight className="h-4 w-4"/></a></div></section>
  <footer className="marketplace-global-footer"><div className="mx-auto grid max-w-[1440px] gap-9 px-5 py-12 sm:grid-cols-2 sm:px-8 lg:grid-cols-[1.3fr_1fr_1fr_1fr] lg:px-10"><div><a href="/marketplace" className="text-xl font-extrabold">ElooGo<span className="ml-1 text-primary">.</span></a><p className="mt-3 max-w-xs text-sm leading-6 opacity-65">Un univers de boutiques et de découvertes, au même endroit.</p></div><div><h3 className="text-xs font-extrabold uppercase tracking-widest">Découvrir</h3><div className="mt-4 grid gap-3 text-sm opacity-75"><a href="/marketplace">Accueil Marketplace</a><a href="/marketplace/categories/electronics">Électronique</a><a href="/marketplace/categories/fashion">Mode & accessoires</a><a href="/marketplace/categories/home-living">Maison & décoration</a></div></div><div><h3 className="text-xs font-extrabold uppercase tracking-widest">Mon espace</h3><div className="mt-4 grid gap-3 text-sm opacity-75"><a href="/marketplace/cart">Mon panier</a><a href="/marketplace/favorites">Mes favoris</a><a href="/marketplace/orders/">Mes commandes</a></div></div><div><h3 className="text-xs font-extrabold uppercase tracking-widest">Vendeurs</h3><div className="mt-4 grid gap-3 text-sm opacity-75"><a href="/marketplace/sell">Devenir vendeur</a><a href="/marketplace/seller">Espace vendeur</a></div></div></div><div className="marketplace-footer-bottom mx-auto flex max-w-[1440px] flex-wrap justify-between gap-3 border-t border-white/15 px-5 py-5 text-xs opacity-60 sm:px-8 lg:px-10"><span>© {new Date().getFullYear()} ElooGo Marketplace. Tous droits réservés.</span><span>Une expérience ElooGo</span></div></footer>
  <nav className="marketplace-bottom-nav fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 gap-1 px-2 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2 md:hidden"><a href="/marketplace" aria-current="page" className="flex flex-col items-center gap-1 rounded-xl py-1 text-[10px] font-bold"><Store className="h-5 w-5"/>Accueil</a><a href="/marketplace/orders/" className="flex flex-col items-center gap-1 rounded-xl py-1 text-[10px] font-semibold"><ShoppingBag className="h-5 w-5"/>Commandes</a><a href="/marketplace/favorites" className="flex flex-col items-center gap-1 rounded-xl py-1 text-[10px] font-semibold"><Heart className="h-5 w-5"/><span>Favoris</span>{favorites.length>0&&<span className="marketplace-bottom-count">{favorites.length}</span>}</a><a href="/marketplace/cart" className="flex flex-col items-center gap-1 rounded-xl py-1 text-[10px] font-semibold"><ShoppingBag className="h-5 w-5"/><span>Panier</span>{cartCount>0&&<span className="marketplace-bottom-count">{cartCount}</span>}</a><a href="/marketplace/sell" className="flex flex-col items-center gap-1 rounded-xl py-1 text-[10px] font-semibold"><Store className="h-5 w-5"/>Vendre</a></nav>
 </main>;
}


function MarketplaceRoute() {
  const location = useLocation();
  const isMarketplaceHome = location.pathname.replace(/\/+$/, "") === "/marketplace";
  return isMarketplaceHome ? <MarketplaceHomePage /> : <Outlet />;
}

export const Route = createFileRoute("/marketplace")({
  component: MarketplaceRoute,
  head: () => ({
    meta: [
      { title: "ElooGo Marketplace — Découvrez, choisissez, achetez" },
      { name: "description", content: "Découvrez les boutiques et les produits de la Marketplace ElooGo." },
    ],
  }),
});
