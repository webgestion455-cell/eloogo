import { type CSSProperties } from "react";

/**
 * Logos SVG officiels, précis et ultra-luxeux pour les moyens de paiement.
 * Résout le problème des logos simplistes et intègre le logo officiel PayPal.
 */
export function PaymentLogo({
  method,
  className = "h-8 w-14",
}: {
  method: string;
  className?: string;
}) {
  const m = method.toLowerCase();

  // 1. PAYPAL (Logo officiel officiel avec double P superposé)
  if (m === "paypal") {
    return (
      <svg
        viewBox="0 0 64 40"
        className={className}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="PayPal"
      >
        <rect width="64" height="40" rx="8" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1" />
        <g transform="translate(14, 8)">
          {/* Double "P" PayPal officiel */}
          {/* Premier P (Bleu foncé #003087) */}
          <path
            d="M5.5 0H16.2C21.8 0 25.2 3.1 24.3 8.3C23.6 12.7 20.3 15.6 15.6 15.6H10.8L8.6 24H3L5.5 0Z"
            fill="#003087"
          />
          {/* Deuxième P (Bleu clair #0079C1 superposé) */}
          <path
            d="M10.8 4.2H19.5C24 4.2 26.8 6.7 26 11C25.4 14.5 22.7 16.8 18.9 16.8H15.1L13.3 24H8.8L10.8 4.2Z"
            fill="#0079C1"
          />
          {/* Zone d'intersection */}
          <path
            d="M15.1 16.8H18.9C22.7 16.8 25.4 14.5 26 11C26.1 10.3 26.1 9.6 25.9 9C25.1 13 22 15.6 17.5 15.6H13.6L12.5 20H15.1L15.1 16.8Z"
            fill="#002169"
            opacity="0.3"
          />
        </g>
      </svg>
    );
  }

  // 2. MOBILE MONEY (MTN, Moov, Orange, Wave)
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
      <svg
        viewBox="0 0 64 40"
        className={className}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Mobile Money"
      >
        <rect width="64" height="40" rx="8" fill="#FFFBEB" stroke="#FDE68A" strokeWidth="1" />
        <g transform="translate(6, 6)">
          {/* Smartphone moderne */}
          <rect x="2" y="1" width="16" height="26" rx="4" fill="#0F172A" />
          <rect x="4" y="3" width="12" height="18" rx="2" fill="#F8FAFC" />
          <circle cx="10" cy="23.5" r="1.3" fill="#64748B" />
          {/* Écran avec onde */}
          <circle cx="10" cy="10" r="3.5" fill="#FFCC00" />
          <path d="M8 10L12 10" stroke="#000" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M10 8L10 12" stroke="#000" strokeWidth="1.2" strokeLinecap="round" />
          {/* Ondes sans fil dynamiques aux couleurs Mobile Money d'Afrique */}
          <path
            d="M24 7C29 10.5 29 18.5 24 22"
            stroke="#FFCC00"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M29 4C36 8.5 36 21.5 29 25"
            stroke="#0284C7"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M34 1C43 6.5 43 24.5 34 29"
            stroke="#10B981"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  }

  // 3. CARTE BANCAIRE (Visa & Mastercard avec puce dorée EMV)
  if (m === "card" || m === "stripe" || m === "visa" || m === "mastercard") {
    return (
      <svg
        viewBox="0 0 64 40"
        className={className}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Carte Bancaire"
      >
        <defs>
          <linearGradient id="card-grad-luxe" x1="0" y1="0" x2="64" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1E293B" />
            <stop offset="1" stopColor="#090D16" />
          </linearGradient>
        </defs>
        <rect width="64" height="40" rx="8" fill="url(#card-grad-luxe)" stroke="#334155" strokeWidth="0.8" />
        {/* Puce EMV réaliste */}
        <g transform="translate(8, 10)">
          <rect width="10" height="8" rx="1.5" fill="#FBBF24" />
          <path d="M0 4H10M5 0V8M2.5 0V8M7.5 0V8" stroke="#B45309" strokeWidth="0.5" />
        </g>
        {/* Cercles entrelacés Mastercard */}
        <circle cx="43" cy="26" r="6" fill="#EB001B" />
        <circle cx="51" cy="26" r="6" fill="#F79E1B" fillOpacity="0.9" />
        <path
          d="M47 21.8C48.3 22.9 49.2 24.5 49.2 26C49.2 27.5 48.3 29.1 47 30.2C45.7 29.1 44.8 27.5 44.8 26C44.8 24.5 45.7 22.9 47 21.8Z"
          fill="#FF5F00"
        />
      </svg>
    );
  }

  // 4. ESPÈCES / CASH (Billet fiduciaire émeraude avec gravure)
  if (m === "cash" || m === "especes") {
    return (
      <svg
        viewBox="0 0 64 40"
        className={className}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Espèces"
      >
        <rect width="64" height="40" rx="8" fill="#ECFDF5" stroke="#A7F3D0" strokeWidth="1" />
        <rect x="7" y="8" width="50" height="24" rx="4" fill="#059669" />
        <rect x="10" y="11" width="44" height="18" rx="2" stroke="#34D399" strokeWidth="0.8" strokeDasharray="2 2" fill="none" />
        {/* Rosace centrale */}
        <circle cx="32" cy="20" r="6" fill="#10B981" />
        <circle cx="32" cy="20" r="4" fill="#ECFDF5" />
        <text x="32" y="22.5" textAnchor="middle" fill="#047857" fontSize="7" fontWeight="bold" fontFamily="sans-serif">
          $
        </text>
        {/* Motifs coins */}
        <circle cx="14" cy="15" r="1.5" fill="#A7F3D0" />
        <circle cx="50" cy="15" r="1.5" fill="#A7F3D0" />
        <circle cx="14" cy="25" r="1.5" fill="#A7F3D0" />
        <circle cx="50" cy="25" r="1.5" fill="#A7F3D0" />
      </svg>
    );
  }

  // 5. VIREMENT BANCAIRE (Transfert)
  if (m === "transfer" || m === "virement" || m === "bank") {
    return (
      <svg
        viewBox="0 0 64 40"
        className={className}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Virement Bancaire"
      >
        <rect width="64" height="40" rx="8" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="1" />
        {/* Bâtiment Banque */}
        <path d="M32 9L18 15H46L32 9Z" fill="#1D4ED8" />
        <rect x="21" y="17" width="3.5" height="9" rx="0.5" fill="#2563EB" />
        <rect x="28" y="17" width="3.5" height="9" rx="0.5" fill="#2563EB" />
        <rect x="35" y="17" width="3.5" height="9" rx="0.5" fill="#2563EB" />
        <rect x="42" y="17" width="3.5" height="9" rx="0.5" fill="#2563EB" />
        <rect x="16" y="27" width="32" height="3" rx="0.5" fill="#1E40AF" />
      </svg>
    );
  }

  // Fallback élégant
  return (
    <svg viewBox="0 0 64 40" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="40" rx="8" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1" />
      <circle cx="32" cy="20" r="7" fill="#94A3B8" />
    </svg>
  );
}

/** Badge individuel avec titre, sous-titre, logo et état sélectionné */
export function PaymentMethodBadge({
  id,
  title,
  subtitle,
  selected,
  onClick,
}: {
  id: string;
  title: string;
  subtitle?: string;
  selected?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-all ${
        selected
          ? "border-site bg-site/5 ring-2 ring-site/25 shadow-sm"
          : "border-border bg-card hover:border-muted-foreground/30 hover:bg-muted/30"
      }`}
    >
      <div className="shrink-0">
        <PaymentLogo method={id} className="h-9 w-14 shadow-2xs rounded-lg" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold tracking-tight">{title}</p>
          {selected && (
            <span className="inline-flex items-center rounded-full bg-site px-2 py-0.5 text-[10px] font-bold text-on-site">
              Sélectionné
            </span>
          )}
        </div>
        {subtitle && (
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
        )}
      </div>
      <div
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-all ${
          selected ? "border-site bg-site text-on-site" : "border-muted-foreground/30"
        }`}
      >
        {selected && (
          <span className="h-2 w-2 rounded-full bg-current" />
        )}
      </div>
    </button>
  );
}
