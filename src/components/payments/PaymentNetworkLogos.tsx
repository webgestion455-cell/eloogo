export type Brand = "mtn" | "moov" | "orange" | "wave" | "celtiis" | "free" | "airtel" | "togocel" | "coris" | "bmo" | "visa" | "mastercard" | "paypal" | "fedapay" | "qospay" | "stripe";

const BRAND_LABEL: Record<Brand, string> = {
  mtn: "MTN Mobile Money", moov: "Moov Money", orange: "Orange Money",
  wave: "Wave", celtiis: "Celtiis Cash", free: "Free Sénégal", airtel: "Airtel Money Niger", togocel: "Togocel T-Money", coris: "Coris Money", bmo: "BMO", visa: "Visa", mastercard: "Mastercard",
  paypal: "PayPal", fedapay: "FedaPay", qospay: "QOSPAY", stripe: "Stripe",
};

function Mark({ brand }: { brand: Brand }) {
  const common = { role: "img" as const, "aria-label": BRAND_LABEL[brand], viewBox: "0 0 180 64", className: "h-full w-full" };
  const word = (label: string, fill: string, weight = 800) => <svg {...common}><text x="90" y="42" textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="34" fontWeight={weight} letterSpacing="-1.2" fill={fill}>{label}</text></svg>;
  switch (brand) {
    case "mtn": return <svg {...common}><circle cx="28" cy="32" r="23" fill="#FFCC00"/><text x="28" y="39" textAnchor="middle" fontFamily="Arial" fontSize="17" fontWeight="900" fill="#111">MTN</text><text x="120" y="39" textAnchor="middle" fontFamily="Arial" fontSize="27" fontWeight="800" fill="#171717">MoMo</text></svg>;
    case "moov": return <svg {...common}><path d="M18 43 34 14l16 29M50 43 66 14l16 29" fill="none" stroke="#0876C9" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/><text x="126" y="41" textAnchor="middle" fontFamily="Arial" fontSize="29" fontWeight="800" fill="#0876C9">moov</text></svg>;
    case "celtiis": return <svg {...common}><circle cx="31" cy="32" r="19" fill="#F4B000"/><path d="M21 22 41 42M41 22 21 42" stroke="#fff" strokeWidth="5" strokeLinecap="round"/><text x="116" y="41" textAnchor="middle" fontFamily="Arial" fontSize="26" fontWeight="800" fill="#202020">celtiis</text></svg>;
    case "orange": return <svg {...common}><rect x="9" y="10" width="44" height="44" rx="8" fill="#F36F21"/><text x="31" y="39" textAnchor="middle" fontFamily="Arial" fontSize="13" fontWeight="800" fill="white">O</text><text x="119" y="40" textAnchor="middle" fontFamily="Arial" fontSize="26" fontWeight="800" fill="#F36F21">orange</text></svg>;
    case "wave": return <svg {...common}><path d="M10 38c13-23 26-23 39 0s26 23 39 0" fill="none" stroke="#1687F8" strokeWidth="9" strokeLinecap="round"/><text x="139" y="41" textAnchor="middle" fontFamily="Arial" fontSize="25" fontWeight="800" fill="#1687F8">wave</text></svg>;
    case "free": return <svg {...common}><circle cx="31" cy="32" r="22" fill="#E4002B"/><path d="M23 19h18v6H29v5h10v6H29v9h-6z" fill="#fff"/><text x="119" y="41" textAnchor="middle" fontFamily="Arial" fontSize="28" fontWeight="800" fill="#E4002B">free</text></svg>;
    case "airtel": return <svg {...common}><circle cx="31" cy="32" r="22" fill="#E31B36"/><path d="M19 42 31 17l12 25h-8l-4-9-4 9z" fill="#fff"/><text x="119" y="41" textAnchor="middle" fontFamily="Arial" fontSize="27" fontWeight="800" fill="#E31B36">airtel</text></svg>;
    case "togocel": return <svg {...common}><circle cx="31" cy="32" r="22" fill="#079447"/><path d="M18 25h26v6H34v17h-7V31h-9z" fill="#fff"/><text x="119" y="41" textAnchor="middle" fontFamily="Arial" fontSize="24" fontWeight="800" fill="#079447">T-Money</text></svg>;
    case "coris": return <svg {...common}><circle cx="31" cy="32" r="22" fill="#E9A51A"/><path d="M40 23a13 13 0 1 0 0 18" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round"/><text x="119" y="41" textAnchor="middle" fontFamily="Arial" fontSize="25" fontWeight="800" fill="#3B3B3B">CORIS</text></svg>;
    case "bmo": return <svg {...common}><circle cx="31" cy="32" r="22" fill="#116A9C"/><path d="M20 39V25l11-7 11 7v14H20Z" fill="none" stroke="#fff" strokeWidth="3"/><text x="119" y="41" textAnchor="middle" fontFamily="Arial" fontSize="29" fontWeight="800" fill="#116A9C">BMO</text></svg>;
    case "visa": return <svg {...common}><text x="90" y="47" textAnchor="middle" fontFamily="Arial" fontSize="52" fontStyle="italic" fontWeight="900" letterSpacing="-3" fill="#173B7A">VISA</text></svg>;
    case "mastercard": return <svg {...common}><circle cx="73" cy="31" r="23" fill="#EB001B"/><circle cx="107" cy="31" r="23" fill="#F79E1B" fillOpacity=".95"/><text x="90" y="61" textAnchor="middle" fontFamily="Arial" fontSize="10" fontWeight="700" fill="#333">mastercard</text></svg>;
    case "paypal": return <svg {...common}><path d="M45 10h35c19 0 27 10 23 27-4 16-14 22-31 22H56l-4 5H31l10-47c1-5 2-7 4-7Z" fill="#003087"/><path d="M65 17h35c18 0 25 10 21 26-4 15-14 21-30 21H76l-4 5H52l10-45c1-5 1-7 3-7Z" fill="#009CDE"/></svg>;
    case "fedapay": return <svg {...common}><path d="M28 10h35c15 0 22 8 19 21-3 13-12 19-26 19H43l-4 7H18l10-40c1-4 1-7 0-7Z" fill="#E83E8C"/><text x="119" y="42" textAnchor="middle" fontFamily="Arial" fontSize="25" fontWeight="800" fill="#26213B">FedaPay</text></svg>;
    case "qospay": return <svg {...common}><rect x="8" y="7" width="164" height="50" rx="12" fill="#F1F5FA"/><path d="M27 32a14 14 0 1 1 28 0 14 14 0 0 1-28 0Zm22 10 10 9" fill="none" stroke="#173B70" strokeWidth="5" strokeLinecap="round"/><text x="112" y="41" textAnchor="middle" fontFamily="Arial" fontSize="25" fontWeight="900" letterSpacing="1" fill="#173B70">QOSPAY</text></svg>;
    case "stripe": return word("stripe", "#635BFF");
  }
}

export function PaymentBrandLogo({ brand, className = "h-10 w-28" }: { brand: Brand; className?: string }) {
  return <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1 ${className}`}><Mark brand={brand} /></span>;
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
  if (m.includes("free")) return <PaymentBrandLogo brand="free" className={className} />;
  if (m.includes("airtel")) return <PaymentBrandLogo brand="airtel" className={className} />;
  if (m.includes("togocel") || m.includes("t-money")) return <PaymentBrandLogo brand="togocel" className={className} />;
  if (m.includes("coris")) return <PaymentBrandLogo brand="coris" className={className} />;
  if (m.includes("bmo")) return <PaymentBrandLogo brand="bmo" className={className} />;
  if (m.includes("visa")) return <PaymentBrandLogo brand="visa" className={className} />;
  if (m.includes("mastercard")) return <PaymentBrandLogo brand="mastercard" className={className} />;
  if (m === "card") return <span className={`grid min-w-0 grid-cols-2 items-center gap-2 rounded-xl bg-white px-2 py-1 sm:gap-3 sm:px-3 ${className}`} aria-label="Visa et Mastercard"><PaymentBrandLogo brand="visa" className="h-9 w-full sm:h-12" /><PaymentBrandLogo brand="mastercard" className="h-9 w-full sm:h-12" /></span>;
  if (m.includes("mobile")) return <span className={`grid min-w-0 grid-cols-3 grid-rows-2 items-center gap-x-2 gap-y-1 rounded-xl bg-white px-2 py-1 sm:gap-x-3 sm:px-3 ${className}`} aria-label="MTN, Moov, Celtiis, Wave et Orange Money">
    <PaymentBrandLogo brand="mtn" className="h-7 w-full sm:h-9" />
    <PaymentBrandLogo brand="moov" className="h-7 w-full sm:h-9" />
    <PaymentBrandLogo brand="celtiis" className="h-7 w-full sm:h-9" />
    <PaymentBrandLogo brand="wave" className="h-7 w-full sm:h-9" />
    <PaymentBrandLogo brand="orange" className="h-7 w-full sm:h-9" />
    <span className="text-center text-[9px] font-medium leading-tight text-slate-500 sm:text-[10px]">Selon le pays</span>
  </span>;
  return <span className={`inline-flex min-w-0 items-center justify-center rounded-lg bg-white px-3 text-sm font-semibold text-slate-700 ${className}`}>{method}</span>;
}
