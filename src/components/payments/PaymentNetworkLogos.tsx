type Brand = "mtn" | "moov" | "orange" | "wave" | "celtiis" | "visa" | "mastercard" | "paypal" | "fedapay" | "qospay" | "stripe";

const LABEL: Record<Brand, string> = {
  mtn: "MTN Mobile Money",
  moov: "Moov Money",
  orange: "Orange Money",
  wave: "Wave",
  celtiis: "Celtiis Cash",
  visa: "Visa",
  mastercard: "Mastercard",
  paypal: "PayPal",
  fedapay: "FedaPay",
  qospay: "QOSPAY",
  stripe: "Stripe",
};

// Official payment-network SVG assets published by FedaPay on its merchant dashboard.
// Providers without a verified public brand asset are shown as a neutral wordmark,
// never as a hand-redrawn approximation of their trademark.
const OFFICIAL_LOGOS: Partial<Record<Brand, string>> = {
  mtn: "https://dashboard.fedapay.com/storage/channel-logos/mtn.svg",
  moov: "https://dashboard.fedapay.com/storage/channel-logos/moov.svg",
  celtiis: "https://dashboard.fedapay.com/storage/channel-logos/celtiis.svg",
  visa: "https://dashboard.fedapay.com/storage/channel-logos/oJOcmNds1GKHmpcY8JRtWWTXdkV7EcYbMmV6MmhV.svg",
  mastercard: "https://dashboard.fedapay.com/storage/channel-logos/dUt5prNNjOeyqQX7bePTIl1Lo0gUKueqqZM9W8CU.svg",
  fedapay: "https://www.fedapay.com/_next/static/media/logo_fedapay.f31cf8ed.svg",
};

export function PaymentBrandLogo({ brand, className = "h-10 w-28" }: { brand: Brand; className?: string }) {
  const src = OFFICIAL_LOGOS[brand];
  if (src) {
    return <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden bg-white ${className}`}>
      <img src={src} alt={LABEL[brand]} loading="lazy" decoding="async" className="h-full w-full object-contain" />
    </span>;
  }
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-white px-2 text-center text-sm font-semibold tracking-tight text-slate-800 ${className}`} role="img" aria-label={LABEL[brand]}>{LABEL[brand]}</span>;
}

export function PaymentLogo({ method, className = "h-10 w-28" }: { method: string; className?: string }) {
  const m = method.toLowerCase();
  if (m.includes("fedapay")) return <PaymentBrandLogo brand="fedapay" className={className} />;
  if (m.includes("qospay")) return <span className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-white px-2 font-black tracking-[.12em] text-[#173B70] ${className}`} role="img" aria-label="QOSPAY">QOSPAY</span>;
  if (m.includes("qospay")) return <PaymentBrandLogo brand="qospay" className={className} />;
  if (m.includes("stripe")) return <PaymentBrandLogo brand="stripe" className={className} />;
  if (m.includes("paypal")) return <PaymentBrandLogo brand="paypal" className={className} />;
  if (m.includes("mtn")) return <PaymentBrandLogo brand="mtn" className={className} />;
  if (m.includes("moov")) return <PaymentBrandLogo brand="moov" className={className} />;
  if (m.includes("orange")) return <span className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-white px-2 font-bold text-[#F36F21] ${className}`} role="img" aria-label="Orange Money">orange</span>;
  if (m.includes("wave")) return <span className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-white px-2 font-bold text-[#1687F8] ${className}`} role="img" aria-label="Wave">wave</span>;
  if (m.includes("celtiis") || m.includes("sbin")) return <PaymentBrandLogo brand="celtiis" className={className} />;
  if (m.includes("visa")) return <PaymentBrandLogo brand="visa" className={className} />;
  if (m.includes("mastercard")) return <PaymentBrandLogo brand="mastercard" className={className} />;
  if (m === "card") return <span className={`grid grid-cols-2 items-center gap-3 rounded-xl bg-white px-3 py-2 ${className}`} aria-label="Visa et Mastercard"><PaymentBrandLogo brand="visa" className="h-8 w-full" /><PaymentBrandLogo brand="mastercard" className="h-8 w-full" /></span>;
  if (m.includes("mobile")) return <span className={`grid grid-cols-3 grid-rows-2 items-center gap-x-2 gap-y-0 rounded-xl bg-white px-3 py-1 ${className}`} aria-label="Réseaux Mobile Money disponibles selon le pays"><PaymentBrandLogo brand="mtn" className="h-7 w-full" /><PaymentBrandLogo brand="moov" className="h-7 w-full" /><PaymentBrandLogo brand="celtiis" className="h-7 w-full" /><span className="text-center text-[10px] font-bold text-[#1687F8]">Wave</span><span className="text-center text-[10px] font-bold text-[#F36F21]">Orange</span><span className="text-center text-[9px] font-medium text-slate-500">Selon le pays</span></span>;
  return <span className={`inline-flex items-center justify-center rounded-lg bg-white px-3 text-sm font-semibold text-slate-700 ${className}`}>{method}</span>;
}
