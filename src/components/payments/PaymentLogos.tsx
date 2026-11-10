import { type CSSProperties } from "react";

/**
 * Logos SVG officiels avec micro-animations CSS modernes.
 */
export function PaymentLogo({
  method,
  className = "h-8 w-14",
}: {
  method: string;
  className?: string;
}) {
  const m = method.toLowerCase();

  // 1. PAYPAL (Logo officiel animé avec double P superposé)
  if (m === "paypal") {
    return (
      <div className="group relative inline-flex transition-transform duration-300 hover:scale-105">
        <svg
          viewBox="0 0 64 40"
          className={`${className} drop-shadow-sm transition-all duration-300 group-hover:drop-shadow-md`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="PayPal"
        >
          <rect
            width="64"
            height="40"
            rx="8"
            fill="#F8FAFC"
            stroke="#E2E8F0"
            strokeWidth="1"
          />
          <g transform="translate(14, 8)">
            {/* Premier P Bleu foncé */}
            <path
              d="M5.5 0H16.2C21.8 0 25.2 3.1 24.3 8.3C23.6 12.7 20.3 15.6 15.6 15.6H10.8L8.6 24H3L5.5 0Z"
              fill="#003087"
              className="transition-colors duration-300 group-hover:fill-[#002060]"
            />
            {/* Deuxième P Bleu ciel superposé */}
            <path
              d="M10.8 4.2H19.5C24 4.2 26.8 6.7 26 11C25.4 14.5 22.7 16.8 18.9 16.8H15.1L13.3 24H8.8L10.8 4.2Z"
              fill="#0079C1"
              className="transition-colors duration-300 group-hover:fill-[#0094e8]"
            />
            {/* Zone d'intersection */}
            <path
              d="M15.1 16.8H18.9C22.7 16.8 25.4 14.5 26 11C26.1 10.3 26.1 9.6 25.9 9C25.1 13 22 15.6 17.5 15.6H13.6L12.5 20H15.1L15.1 16.8Z"
              fill="#002169"
              opacity="0.35"
            />
          </g>
        </svg>
      </div>
    );
  }

  // 2. MOBILE MONEY (MTN, Moov, Orange, Wave) avec ondes pulsantes
  if (
    m === "mobile_money" ||
    m === "fedapay" ||
    m === "momo" ||
    m === "mtn" ||
    m === "moov" ||
    m === "wave" ||
    m === "orange"
  ) {
    return (
      <div className="group relative inline-flex transition-transform duration-300 hover:scale-105">
        <svg
          viewBox="0 0 64 40"
          className={`${className} drop-shadow-sm transition-all duration-300 group-hover:drop-shadow-md`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Mobile Money"
        >
          <rect
            width="64"
            height="40"
            rx="8"
            fill="#FFFBEB"
            stroke="#FDE68A"
            strokeWidth="1"
          />
          <g transform="translate(6, 6)">
            {/* Téléphone portable */}
            <rect x="2" y="1" width="16" height="26" rx="4" fill="#0F172A" />
            <rect x="4" y="3" width="12" height="18" rx="2" fill="#F8FAFC" />
            <circle cx="10" cy="23.5" r="1.3" fill="#64748B" />
            <circle cx="10" cy="10" r="3.5" fill="#FFCC00" />
            <path
              d="M8 10L12 10"
              stroke="#000"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <path
              d="M10 8L10 12"
              stroke="#000"
              strokeWidth="1.2"
              strokeLinecap="round"
            />

            {/* Ondes radio avec animation d'impulsion */}
            <path
              d="M24 7C29 10.5 29 18.5 24 22"
              stroke="#FFCC00"
              strokeWidth="2.8"
              strokeLinecap="round"
              className="animate-pulse"
            />
            <path
              d="M29 4C36 8.5 36 21.5 29 25"
              stroke="#0284C7"
              strokeWidth="2.8"
              strokeLinecap="round"
              style={{
                animation: "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
                animationDelay: "200ms",
              }}
            />
            <path
              d="M34 1C43 6.5 43 24.5 34 29"
              stroke="#10B981"
              strokeWidth="2.8"
              strokeLinecap="round"
              style={{
                animation: "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
                animationDelay: "400ms",
              }}
            />
          </g>
        </svg>
      </div>
    );
  }

  // 3. CARTE BANCAIRE (Visa / Mastercard luxe avec puce dorée)
  return (
    <div className="group relative inline-flex transition-transform duration-300 hover:scale-105">
      <svg
        viewBox="0 0 64 40"
        className={`${className} drop-shadow-sm transition-all duration-300 group-hover:drop-shadow-md`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Carte Bancaire"
      >
        <defs>
          <linearGradient
            id="card-grad"
            x1="0"
            y1="0"
            x2="64"
            y2="40"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#1E293B" />
            <stop offset="1" stopColor="#090D16" />
          </linearGradient>
        </defs>

        <rect
          width="64"
          height="40"
          rx="8"
          fill="url(#card-grad)"
          stroke="#334155"
          strokeWidth="0.8"
        />

        {/* Puce EMV dorée */}
        <g transform="translate(8, 10)">
          <rect width="10" height="8" rx="1.5" fill="#FBBF24" />
          <path
            d="M0 4H10M5 0V8M2.5 0V8M7.5 0V8"
            stroke="#B45309"
            strokeWidth="0.5"
          />
        </g>

        {/* Pastilles Mastercard superposées */}
        <circle cx="43" cy="26" r="6" fill="#EB001B" />
        <circle
          cx="51"
          cy="26"
          r="6"
          fill="#F79E1B"
          fillOpacity="0.9"
        />
        <path
          d="M47 21.8C48.6 23 49.6 24.8 49.6 26C49.6 27.2 48.6 29 47 30.2C45.4 29 44.4 27.2 44.4 26C44.4 24.8 45.4 23 47 21.8Z"
          fill="#FF5F00"
        />
      </svg>
    </div>
  );
}

/**
 * Badge compact pour identifier le mode de règlement
 * dans le checkout public.
 */
export function PaymentMethodBadge({
  method,
}: {
  method: string;
}) {
  const normalizedMethod = method.toLowerCase();

  const labels: Record<string, string> = {
    cash: "Espèces",
    mobile_money: "Mobile Money",
    card: "Carte bancaire",
    transfer: "Virement",
  };

  const label = labels[normalizedMethod] ?? method;

  if (
    normalizedMethod === "mobile_money" ||
    normalizedMethod === "card"
  ) {
    return (
      <span
        className="inline-flex shrink-0 items-center"
        aria-label={label}
        title={label}
      >
        <PaymentLogo
          method={normalizedMethod}
          className="h-7 w-11"
        />
      </span>
    );
  }

  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full border bg-background px-2.5 py-1 text-[10px] font-semibold text-muted-foreground"
      aria-label={label}
      title={label}
    >
      {label}
    </span>
  );
}


const NETWORKS = [
  { name: "MTN MoMo", color: "#F5C400", text: "#171717" },
  { name: "Moov Money", color: "#0875C9", text: "#FFFFFF" },
  { name: "Orange Money", color: "#F47721", text: "#FFFFFF" },
  { name: "Wave", color: "#1B6BFF", text: "#FFFFFF" },
  { name: "Free Money", color: "#D71920", text: "#FFFFFF" },
  { name: "Airtel Money", color: "#E32636", text: "#FFFFFF" },
  { name: "Togocel", color: "#D51F2A", text: "#FFFFFF" },
  { name: "Celtiis", color: "#2A8B57", text: "#FFFFFF" },
] as const;

/** Compact vector wordmarks for the mobile-money networks supported across markets. */
export function PaymentNetworkMarks() {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Réseaux de paiement mobile">
      {NETWORKS.map((network) => (
        <span key={network.name} className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2 py-1.5 shadow-sm">
          <svg viewBox="0 0 18 18" className="h-4 w-4 shrink-0" role="img" aria-label={network.name}>
            <rect x="1" y="1" width="16" height="16" rx="5" fill={network.color} />
            <path d="M5 9h8M9 5v8" stroke={network.text} strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <span className="whitespace-nowrap text-[10px] font-semibold leading-none">{network.name}</span>
        </span>
      ))}
    </div>
  );
}
