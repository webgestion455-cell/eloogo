type Brand = "mtn" | "moov" | "orange" | "wave" | "celtiis" | "visa" | "mastercard" | "paypal";

const BRAND_META: Record<Brand, { label: string; color: string }> = {
  mtn: { label: "MTN MoMo", color: "#FFCC00" },
  moov: { label: "Moov Money", color: "#1476C6" },
  orange: { label: "Orange Money", color: "#F58220" },
  wave: { label: "Wave", color: "#1B70E8" },
  celtiis: { label: "Celtiis", color: "#00A99D" },
  visa: { label: "Visa", color: "#1A1F71" },
  mastercard: { label: "Mastercard", color: "#EB001B" },
  paypal: { label: "PayPal", color: "#003087" },
};

/** Compact, crisp vector mark for a single payment network. */
export function PaymentBrandLogo({
  brand,
  className = "h-9 w-14",
}: {
  brand: Brand;
  className?: string;
}) {
  const meta = BRAND_META[brand];
  return (
    <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200/80 bg-white ${className}`}
      role="img" aria-label={meta.label}>
      <svg viewBox="0 0 112 64" className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
        {brand === "mtn" && <>
          <rect x="5" y="5" width="102" height="54" rx="12" fill="#FFCC00" />
          <text x="56" y="39" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="27" fontWeight="900" fill="#111">MTN</text>
        </>}
        {brand === "moov" && <>
          <text x="56" y="34" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="25" fontWeight="800" fill="#1476C6">moov</text>
          <text x="56" y="48" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="8" fontWeight="700" letterSpacing="1.4" fill="#344054">MONEY</text>
        </>}
        {brand === "orange" && <>
          <circle cx="56" cy="32" r="24" fill="#F58220" />
          <text x="56" y="38" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="15" fontWeight="800" fill="white">orange</text>
        </>}
        {brand === "wave" && <>
          <path d="M13 34c10-17 20-17 30 0s20 17 30 0 16-15 26-2" fill="none" stroke="#1B70E8" strokeWidth="7" strokeLinecap="round"/>
          <text x="56" y="54" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="10" fontWeight="800" fill="#1B70E8">WAVE</text>
        </>}
        {brand === "celtiis" && <>
          <circle cx="56" cy="26" r="13" fill="#00A99D"/>
          <path d="M42 38c8 8 20 8 28 0" fill="none" stroke="#00A99D" strokeWidth="5" strokeLinecap="round"/>
          <text x="56" y="54" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="15" fontWeight="800" fill="#087F78">celtiis</text>
        </>}
        {brand === "visa" && <text x="56" y="43" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="34" fontWeight="900" fontStyle="italic" fill="#1A1F71">VISA</text>}
        {brand === "mastercard" && <>
          <circle cx="47" cy="32" r="19" fill="#EB001B"/>
          <circle cx="65" cy="32" r="19" fill="#F79E1B"/>
          <path d="M56 17a19 19 0 0 1 0 30 19 19 0 0 1 0-30" fill="#FF5F00"/>
        </>}
        {brand === "paypal" && <>
          <path d="M38 13h23c12 0 17 7 15 17-2 9-8 14-18 14H48l-3 9H31l7-40Z" fill="#003087"/>
          <path d="M48 19h19c10 0 14 6 12 14-2 8-7 12-16 12h-9l-2 8H41l7-34Z" fill="#009CDE"/>
        </>}
      </svg>
    </span>
  );
}

/** Payment-network marks used by checkout surfaces. Provider names are intentionally
 * not presented as payment methods: customers choose the network they recognize. */
export function PaymentLogo({
  method,
  className = "h-8 w-14",
}: {
  method: string;
  className?: string;
}) {
  const m = method.toLowerCase();
  if (m.includes("paypal")) return <PaymentBrandLogo brand="paypal" className={className} />;
  if (m.includes("mtn")) return <PaymentBrandLogo brand="mtn" className={className} />;
  if (m.includes("moov")) return <PaymentBrandLogo brand="moov" className={className} />;
  if (m.includes("orange")) return <PaymentBrandLogo brand="orange" className={className} />;
  if (m.includes("wave")) return <PaymentBrandLogo brand="wave" className={className} />;
  if (m.includes("celtiis") || m.includes("sbin")) return <PaymentBrandLogo brand="celtiis" className={className} />;
  if (m.includes("visa")) return <PaymentBrandLogo brand="visa" className={className} />;
  if (m.includes("mastercard")) return <PaymentBrandLogo brand="mastercard" className={className} />;

  const brands: Brand[] = m === "card" ? ["visa", "mastercard"] : ["mtn", "moov", "orange", "wave", "celtiis"];
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`} role="group"
      aria-label={m === "card" ? "Visa et Mastercard" : "Réseaux Mobile Money"}>
      {brands.map((brand) => <PaymentBrandLogo key={brand} brand={brand} className="h-full min-w-0 flex-1" />)}
    </span>
  );
}

/** Compact badge for identifying the settlement mode in order history. */
export function PaymentMethodBadge({ method }: { method: string }) {
  const normalizedMethod = method.toLowerCase();
  const labels: Record<string, string> = {
    cash: "Espèces",
    mobile_money: "Mobile Money",
    card: "Carte bancaire",
    transfer: "Virement",
  };
  const label = labels[normalizedMethod] ?? method;
  if (normalizedMethod === "mobile_money" || normalizedMethod === "card") {
    return <span className="inline-flex shrink-0 items-center" aria-label={label} title={label}>
      <PaymentLogo method={normalizedMethod} className="h-7 w-24" />
    </span>;
  }
  return <span className="inline-flex shrink-0 items-center rounded-full border bg-background px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">{label}</span>;
}
