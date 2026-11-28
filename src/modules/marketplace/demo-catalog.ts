export type MarketplaceDemoProduct = {
  id: string;
  slug: string;
  title: string;
  brand: string;
  categorySlug: string;
  categoryName: string;
  description: string;
  priceMinor: number;
  compareAtPriceMinor: number;
  currency: "XOF";
  image: string;
  storeName: string;
  storeSlug: string;
  badge: string;
};

export const MARKETPLACE_DEMO_STORE = {
  name: "ElooGo Sélection",
  slug: "eloogo-selection",
  countryCode: "BJ",
  description: "Une vitrine de démonstration présentant la diversité des produits que les boutiques pourront proposer sur ElooGo Marketplace."
};

export const MARKETPLACE_DEMO_PRODUCTS: MarketplaceDemoProduct[] = [
  { id:"demo-smartphone", slug:"demo-smartphone-premium", title:"Smartphone nouvelle génération", brand:"Tech & Connect", categorySlug:"electronics", categoryName:"Électronique", description:"Un smartphone de démonstration au design élégant, avec grand écran immersif, appareil photo polyvalent et autonomie pensée pour accompagner les journées actives.", priceMinor:189900, compareAtPriceMinor:219900, currency:"XOF", image:"https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1000&q=85", storeName:"ElooGo Tech", storeSlug:"eloogo-tech", badge:"Sélection" },
  { id:"demo-headphones", slug:"demo-casque-audio", title:"Casque audio sans fil", brand:"Sound Studio", categorySlug:"electronics", categoryName:"Électronique", description:"Un casque audio de démonstration au confort enveloppant, avec coussinets doux et silhouette minimaliste pour écouter musique et podcasts.", priceMinor:64900, compareAtPriceMinor:79900, currency:"XOF", image:"https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1000&q=85", storeName:"ElooGo Tech", storeSlug:"eloogo-tech", badge:"Tendance" },
  { id:"demo-sneakers", slug:"demo-sneakers-urbaines", title:"Sneakers urbaines édition classique", brand:"Urban Motion", categorySlug:"fashion", categoryName:"Mode et accessoires", description:"Une paire de sneakers de démonstration à la ligne intemporelle, conçue pour associer confort quotidien et style urbain.", priceMinor:42500, compareAtPriceMinor:52000, currency:"XOF", image:"https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=85", storeName:"Atelier Urbain", storeSlug:"atelier-urbain", badge:"Coup de cœur" },
  { id:"demo-watch", slug:"demo-montre-minimaliste", title:"Montre minimaliste", brand:"Atelier Temps", categorySlug:"fashion", categoryName:"Mode et accessoires", description:"Une montre de démonstration au cadran épuré et au bracelet raffiné, pensée comme un accessoire discret et élégant.", priceMinor:89500, compareAtPriceMinor:109000, currency:"XOF", image:"https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1000&q=85", storeName:"Atelier Urbain", storeSlug:"atelier-urbain", badge:"Élégance" },
  { id:"demo-chair", slug:"demo-fauteuil-design", title:"Fauteuil design contemporain", brand:"Maison & Forme", categorySlug:"home-living", categoryName:"Maison et décoration", description:"Un fauteuil de démonstration aux lignes douces, pensé pour apporter une touche contemporaine à un salon ou un espace de lecture.", priceMinor:78500, compareAtPriceMinor:92000, currency:"XOF", image:"https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1000&q=85", storeName:"Maison & Forme", storeSlug:"maison-forme", badge:"Maison" },
  { id:"demo-lamp", slug:"demo-lampe-design", title:"Lampe décorative sculpturale", brand:"Maison & Forme", categorySlug:"home-living", categoryName:"Maison et décoration", description:"Une lampe de démonstration à la silhouette sculpturale, idéale pour créer une lumière d'ambiance chaleureuse.", priceMinor:26500, compareAtPriceMinor:34000, currency:"XOF", image:"https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1000&q=85", storeName:"Maison & Forme", storeSlug:"maison-forme", badge:"Design" },
  { id:"demo-skincare", slug:"demo-coffret-soin", title:"Coffret essentiel de soin", brand:"Pure Ritual", categorySlug:"beauty-health", categoryName:"Beauté et soins personnels", description:"Un coffret de démonstration inspiré des routines de soin quotidiennes, présenté dans un emballage sobre et raffiné.", priceMinor:32500, compareAtPriceMinor:41000, currency:"XOF", image:"https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=1000&q=85", storeName:"Pure Ritual", storeSlug:"pure-ritual", badge:"Bien-être" },
  { id:"demo-backpack", slug:"demo-sac-quotidien", title:"Sac à dos essentiel", brand:"Nomad Daily", categorySlug:"fashion", categoryName:"Mode et accessoires", description:"Un sac à dos de démonstration associant rangements pratiques, lignes sobres et format adapté aux déplacements du quotidien.", priceMinor:38500, compareAtPriceMinor:46000, currency:"XOF", image:"https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=1000&q=85", storeName:"Atelier Urbain", storeSlug:"atelier-urbain", badge:"Pratique" },
  { id:"demo-sport-bottle", slug:"demo-gourde-sport", title:"Gourde isotherme active", brand:"Move Everyday", categorySlug:"sports-outdoors", categoryName:"Sport et plein air", description:"Une gourde de démonstration pensée pour accompagner les séances de sport, les sorties et les journées actives.", priceMinor:34900, compareAtPriceMinor:42000, currency:"XOF", image:"https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1000&q=85", storeName:"ElooGo Sport", storeSlug:"eloogo-sport", badge:"Sport" },
  { id:"demo-book-set", slug:"demo-coffret-livres", title:"Coffret découverte lecture", brand:"Librairie Horizon", categorySlug:"books-media", categoryName:"Livres et médias", description:"Un coffret de démonstration qui invite à découvrir de nouvelles lectures et à composer un moment de détente.", priceMinor:15900, compareAtPriceMinor:19900, currency:"XOF", image:"https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&w=1000&q=85", storeName:"Librairie Horizon", storeSlug:"librairie-horizon", badge:"Culture" }
];

export const MARKETPLACE_DEMO_CATEGORIES = [
  { slug:"electronics", name:"Électronique", description:"Technologie, audio et accessoires." },
  { slug:"fashion", name:"Mode et accessoires", description:"Style, essentiels et accessoires." },
  { slug:"home-living", name:"Maison et décoration", description:"Des objets pour vos espaces." },
  { slug:"beauty-health", name:"Beauté et soins", description:"Des essentiels pour prendre soin de soi." },
  { slug:"sports-outdoors", name:"Sport et plein air", description:"Équipement et vie active." },
  { slug:"books-media", name:"Livres et médias", description:"Culture, lecture et divertissement." }
];
