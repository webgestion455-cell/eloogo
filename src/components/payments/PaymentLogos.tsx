import { type CSSProperties } from "react";

const FEDAPAY_LOGO = "https://www.fedapay.com/_next/static/media/logo_fedapay.f31cf8ed.svg";
const FEDAPAY_CHANNELS = [
  { name: "MTN MoMo", src: "https://dashboard.fedapay.com/storage/channel-logos/q8zbgaSmE0XeqCH4qEIlElScW5WAH3C1SSax0UXR.svg" },
  { name: "Moov Money", src: "https://dashboard.fedapay.com/storage/channel-logos/XZpreEC8t6hwxJap5laSkFHid20JMtIsVWY2XRS5.svg" },
  { name: "Celtiis Cash", src: "https://dashboard.fedapay.com/storage/channel-logos/dIbRrg3V67MlicK5QpFChj7rGYUZ2owuK8BxR1nK.svg" },
  { name: "BMO", src: "https://dashboard.fedapay.com/storage/channel-logos/TYom3mQL0QAHpBH2gcrtydIsZn3rNKbynOIhuxDg.svg" },
  { name: "Coris Money", src: "https://dashboard.fedapay.com/storage/channel-logos/3gWu0HvqCqn1CwV3yHQJBqfvk4pqb5G9shB2cWO4.svg" },
  { name: "Mastercard", src: "https://dashboard.fedapay.com/storage/channel-logos/dWAfvDG7fUQoo7FYkUCJPaidCxbNe0uRawsMJBAb.svg" },
  { name: "Visa", src: "https://dashboard.fedapay.com/storage/channel-logos/brYJTLAg32XGxN4ZCyUWI7qmzEAkNawMvmSGSTh0.svg" },
] as const;

export function PaymentLogo({ method, className = "h-8 w-14" }: { method: string; className?: string }) {
  const key = method.toLowerCase();
  if (key === "fedapay") {
    return <span className="inline-flex h-full min-h-10 w-16 shrink-0 items-center justify-center rounded-lg border bg-white px-2">
      <img src={FEDAPAY_LOGO} alt="FedaPay" className="max-h-7 w-full object-contain" loading="eager" />
    </span>;
  }
  if (key === "qospay") {
    return <span aria-label="QOSPAY" className="inline-flex h-full min-h-10 w-16 shrink-0 items-center justify-center rounded-lg border bg-white px-1.5">
      <span className="text-[13px] font-extrabold tracking-tight text-slate-900">QOS<span className="text-orange-600">PAY</span></span>
    </span>;
  }
  if (key === "paypal") {
    return <span className="inline-flex h-full min-h-10 w-16 shrink-0 items-center justify-center rounded-lg border bg-white px-2">
      <svg viewBox="0 0 72 24" className={className} role="img" aria-label="PayPal">
        <path fill="#003087" d="M12 2h12c7 0 10 4 9 10-1 5-5 8-11 8h-5l-2 4H8z"/>
        <path fill="#009cde" d="M20 5h12c6 0 9 4 8 9-1 4-4 7-10 7h-5l-2 4h-7z"/>
        <text x="40" y="17" fontSize="11" fontWeight="700" fill="#003087">PayPal</text>
      </svg>
    </span>;
  }
  if (key === "mobile_money" || key === "momo" || key === "mtn" || key === "moov" || key === "wave" || key === "orange") {
    return <span className="inline-flex h-full min-h-10 w-16 shrink-0 items-center justify-center rounded-lg border bg-white px-2">
      <svg viewBox="0 0 40 28" className={className} role="img" aria-label="Mobile Money">
        <rect x="8" y="2" width="17" height="24" rx="4" fill="#F5C400"/>
        <rect x="11" y="5" width="11" height="14" rx="1.5" fill="#fff"/>
        <circle cx="16.5" cy="22" r="1.2" fill="#171717"/>
      </svg>
    </span>;
  }
  return <span className="inline-flex h-full min-h-10 w-16 shrink-0 items-center justify-center rounded-lg border bg-white px-2" aria-label="Carte bancaire">
    <svg viewBox="0 0 64 40" className={className} role="img" aria-label="Carte bancaire">
      <rect x="1" y="1" width="62" height="38" rx="6" fill="#142b55"/>
      <rect x="1" y="10" width="62" height="7" fill="#fff"/>
      <circle cx="27" cy="27" r="7" fill="#eb001b"/><circle cx="37" cy="27" r="7" fill="#f79e1b"/>
    </svg>
  </span>;
}

export function PaymentMethodBadge({ method }: { method: string }) {
  const normalized = method.toLowerCase();
  const labels: Record<string, string> = { cash: "Espèces", mobile_money: "Mobile Money", card: "Carte bancaire", transfer: "Virement" };
  if (normalized === "mobile_money" || normalized === "card") {
    return <span className="inline-flex shrink-0 items-center" aria-label={labels[normalized]} title={labels[normalized]}>
      <PaymentLogo method={normalized} className="h-7 w-11" />
    </span>;
  }
  return <span className="inline-flex shrink-0 items-center rounded-full border bg-background px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">{labels[normalized] ?? method}</span>;
}

export function PaymentNetworkMarks() {
  return <div className="flex flex-wrap items-center gap-3" aria-label="Moyens de paiement FedaPay">
    {FEDAPAY_CHANNELS.map((channel) => <span key={channel.name} className="inline-flex min-h-12 min-w-20 items-center justify-center rounded-lg border border-border/70 bg-white px-3 py-2">
      <img src={channel.src} alt={channel.name} title={channel.name} className="h-7 max-w-20 object-contain" loading="lazy" />
    </span>)}
  </div>;
}
