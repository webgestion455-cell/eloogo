import { type CSSProperties } from "react";

/** Badges SVG professionnels et animés pour les moyens de paiement. */
export function PaymentLogo({ method, className = "h-8 w-12" }: { method: string; className?: string }) {
  if (method === "mobile_money" || method === "fedapay" || method === "wave" || method === "mtn" || method === "moov") {
    return (
      <svg viewBox="0 0 56 36" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
        <rect width="56" height="36" rx="8" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1.5" />
        <g transform="translate(6, 6)">
          {/* Smartphone */}
          <rect x="2" y="1" width="14" height="22" rx="3" fill="#0F172A" />
          <rect x="4" y="3" width="10" height="15" rx="1.5" fill="#38BDF8" opacity="0.9" />
          <circle cx="9" cy="20.5" r="1" fill="#FFFFFF" />
          {/* Onde Mobile Money */}
          <path d="M22 6C25.5 8.5 25.5 15.5 22 18" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M26 3C31 6.5 31 17.5 26 21" stroke="#E11D48" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
          <path d="M30 1C36.5 5 36.5 19 30 23" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
        </g>
      </svg>
    );
  }
  if (method === "card" || method === "visa" || method === "mastercard") {
    return (
      <svg viewBox="0 0 56 36" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
        <defs>
          <linearGradient id="card-grad" x1="0" y1="0" x2="56" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1E293B" />
            <stop offset="1" stopColor="#0F172A" />
          </linearGradient>
        </defs>
        <rect width="56" height="36" rx="8" fill="url(#card-grad)" />
        {/* Puce EMV */}
        <rect x="8" y="10" width="8" height="6" rx="1.5" fill="#FBBF24" />
        <line x1="8" y1="13" x2="16" y2="13" stroke="#D97706" strokeWidth="0.8" />
        {/* Cercles de carte */}
        <circle cx="38" cy="24" r="5" fill="#EF4444" opacity="0.9" />
        <circle cx="44" cy="24" r="5" fill="#F59E0B" opacity="0.85" />
      </svg>
    );
  }
  if (method === "cash") {
    return (
      <svg viewBox="0 0 56 36" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
        <rect width="56" height="36" rx="8" fill="#ECFDF5" stroke="#A7F3D0" strokeWidth="1.5" />
        <rect x="8" y="7" width="40" height="22" rx="4" fill="#10B981" />
        <circle cx="28" cy="18" r="5" fill="#ECFDF5" />
        <circle cx="28" cy="18" r="3" fill="#059669" />
        <circle cx="14" cy="18" r="1.5" fill="#ECFDF5" />
        <circle cx="42" cy="18" r="1.5" fill="#ECFDF5" />
      </svg>
    );
  }
  if (method === "transfer") {
    return (
      <svg viewBox="0 0 56 36" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
        <rect width="56" height="36" rx="8" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="1.5" />
        {/* Bâtiment Banque */}
        <path d="M28 8L16 14H40L28 8Z" fill="#2563EB" />
        <rect x="18" y="16" width="3" height="8" rx="0.5" fill="#3B82F6" />
        <rect x="24.5" y="16" width="3" height="8" rx="0.5" fill="#3B82F6" />
        <rect x="31" y="16" width="3" height="8" rx="0.5" fill="#3B82F6" />
        <rect x="37.5" y="16" width="3" height="8" rx="0.5" fill="#3B82F6" />
        <rect x="14" y="25" width="28" height="2.5" rx="0.5" fill="#1D4ED8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 56 36" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <rect width="56" height="36" rx="8" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
      <circle cx="28" cy="18" r="6" fill="#94A3B8" />
    </svg>
  );
}

/** Badge individuel avec titre, icône et état sélectionné */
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
      className={`relative flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-all ${
        selected
          ? "border-site bg-site/5 ring-2 ring-site/20 shadow-xs"
          : "border-border bg-card hover:border-muted-foreground/30 hover:bg-muted/40"
      }`}
    >
      <PaymentLogo method={id} className="h-9 w-14 shrink-0 shadow-xs" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-xs sm:text-sm leading-tight text-foreground">{title}</p>
        {subtitle && <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{subtitle}</p>}
      </div>
      <div
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition ${
          selected ? "border-site bg-site text-on-site" : "border-muted-foreground/30"
        }`}
      >
        {selected && (
          <svg className="h-3 w-3 fill-current" viewBox="0 0 20 20">
            <path d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" />
          </svg>
        )}
      </div>
    </button>
  );
}
