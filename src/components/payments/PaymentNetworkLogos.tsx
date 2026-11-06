type Brand = "mtn" | "moov" | "orange" | "wave" | "celtiis" | "visa" | "mastercard" | "paypal" | "fedapay" | "qospay" | "stripe";

const LABEL: Record<Brand, string> = {
  mtn: "MTN Mobile Money", moov: "Moov Money", orange: "Orange Money", wave: "Wave",
  celtiis: "Celtiis", visa: "Visa", mastercard: "Mastercard", paypal: "PayPal",
  fedapay: "FedaPay", qospay: "QOSPAY", stripe: "Stripe",
};

function Mark({ brand }: { brand: Brand }) {
  return <svg viewBox="0 0 180 64" className="h-full w-full" role="img" aria-label={LABEL[brand]} xmlns="http://www.w3.org/2000/svg">
    {brand === "mtn" && <><circle cx="32" cy="32" r="25" fill="#FFCC00"/><text x="32" y="37" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="15" fontWeight="900" fill="#111">MTN</text><text x="68" y="37" fontFamily="Arial,sans-serif" fontSize="22" fontWeight="800" fill="#242424">MoMo</text></>}
    {brand === "moov" && <><path d="M13 43 27 15l14 28" fill="none" stroke="#0878C9" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/><text x="52" y="36" fontFamily="Arial,sans-serif" fontSize="29" fontWeight="800" letterSpacing="-1.5" fill="#0878C9">moov</text><text x="54" y="50" fontFamily="Arial,sans-serif" fontSize="8" fontWeight="700" letterSpacing="2" fill="#43536A">MONEY</text></>}
    {brand === "orange" && <><rect x="8" y="8" width="48" height="48" rx="5" fill="#FF7900"/><text x="32" y="38" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="10" fontWeight="700" fill="white">orange</text><text x="67" y="36" fontFamily="Arial,sans-serif" fontSize="20" fontWeight="700" fill="#262626">Money</text></>}
    {brand === "wave" && <><circle cx="32" cy="32" r="25" fill="#EAF3FF"/><path d="M13 33c8-14 16-14 24 0s16 14 24 0" fill="none" stroke="#1769E0" strokeWidth="7" strokeLinecap="round"/><text x="75" y="39" fontFamily="Arial,sans-serif" fontSize="27" fontWeight="800" letterSpacing="-1" fill="#1769E0">Wave</text></>}
    {brand === "celtiis" && <><path d="M12 42c8-22 23-31 42-26-4 9-11 16-22 21 10-2 19 0 27 7-19 12-35 11-47-2Z" fill="#00A89D"/><text x="66" y="39" fontFamily="Arial,sans-serif" fontSize="24" fontWeight="800" fill="#087F78">celtiis</text></>}
    {brand === "visa" && <text x="90" y="47" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="52" fontWeight="900" fontStyle="italic" letterSpacing="-3" fill="#1A1F71">VISA</text>}
    {brand === "mastercard" && <><circle cx="74" cy="32" r="23" fill="#EB001B"/><circle cx="106" cy="32" r="23" fill="#F79E1B"/><path d="M90 13a23 23 0 0 1 0 38 23 23 0 0 1 0-38" fill="#FF5F00"/></>}
    {brand === "paypal" && <><path d="M48 9h33c18 0 26 10 22 26-3 14-13 21-29 21H60l-3 8H37l11-55Z" fill="#003087"/><path d="M68 16h30c14 0 20 8 17 21-3 12-11 18-25 18H78l-3 7H57l11-46Z" fill="#009CDE"/><text x="112" y="43" fontFamily="Arial,sans-serif" fontSize="25" fontWeight="800" fontStyle="italic" fill="#003087">PayPal</text></>}
    {brand === "fedapay" && <><path d="M20 14h28v9H30v8h15v9H30v11H20V14Z" fill="#5A38D6"/><circle cx="56" cy="20" r="5" fill="#FF9D42"/><text x="70" y="40" fontFamily="Arial,sans-serif" fontSize="26" fontWeight="800" letterSpacing="-1" fill="#25213D">FedaPay</text></>}
    {brand === "qospay" && <><rect x="10" y="10" width="44" height="44" rx="13" fill="#153B70"/><path d="M21 33c0-7 5-12 12-12s12 5 12 12-5 12-12 12-12-5-12-12Zm22 9 8 8" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round"/><text x="65" y="41" fontFamily="Arial,sans-serif" fontSize="27" fontWeight="800" letterSpacing="-1" fill="#153B70">QOSPAY</text></>}
    {brand === "stripe" && <><text x="90" y="45" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="48" fontWeight="900" letterSpacing="-2" fill="#635BFF">stripe</text></>}
  </svg>;
}

export function PaymentBrandLogo({ brand, className = "h-10 w-28" }: { brand: Brand; className?: string }) {
  return <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ${className}`} role="img" aria-label={LABEL[brand]}>
    <Mark brand={brand} />
  </span>;
}

export function PaymentLogo({ method, className = "h-10 w-28" }: { method: string; className?: string }) {
  const m = method.toLowerCase();
  if (m.includes("fedapay")) return <PaymentBrandLogo brand="fedapay" className={className} />;
  if (m.includes("qospay")) return <PaymentBrandLogo brand="qospay" className={className} />;
  if (m.includes("stripe")) return <PaymentBrandLogo brand="stripe" className={className} />;
  if (m.includes("paypal")) return <PaymentBrandLogo brand="paypal" className={className} />;
  if (m.includes("mtn")) return <PaymentBrandLogo brand="mtn" className={className} />;
  if (m.includes("moov")) return <PaymentBrandLogo brand="moov" className={className} />;
  if (m.includes("orange")) return <PaymentBrandLogo brand="orange" className={className} />;
  if (m.includes("wave")) return <PaymentBrandLogo brand="wave" className={className} />;
  if (m.includes("celtiis") || m.includes("sbin")) return <PaymentBrandLogo brand="celtiis" className={className} />;
  if (m.includes("visa")) return <PaymentBrandLogo brand="visa" className={className} />;
  if (m.includes("mastercard")) return <PaymentBrandLogo brand="mastercard" className={className} />;
  if (m === "card") return <span className={`grid grid-cols-2 items-center gap-3 rounded-xl bg-white px-3 py-2 ${className}`} aria-label="Visa et Mastercard"><PaymentBrandLogo brand="visa" className="h-10 w-full" /><PaymentBrandLogo brand="mastercard" className="h-10 w-full" /></span>;
  if (m.includes("mobile")) return <span className={`grid grid-cols-3 items-center gap-2 rounded-xl bg-white px-3 py-2 ${className}`} aria-label="Réseaux Mobile Money disponibles selon le pays"><PaymentBrandLogo brand="orange" className="h-7 w-full" /><PaymentBrandLogo brand="mtn" className="h-7 w-full" /><PaymentBrandLogo brand="moov" className="h-7 w-full" /><PaymentBrandLogo brand="wave" className="h-7 w-full" /><PaymentBrandLogo brand="celtiis" className="h-7 w-full" /></span>;
  return <span className={`inline-flex items-center justify-center rounded-lg bg-white px-3 text-sm font-semibold text-slate-700 ${className}`}>{method}</span>;
}
