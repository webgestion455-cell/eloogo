/** Animated, brand-neutral SVG marks for payment methods (no emojis, theme-aware). */
export function PaymentLogo({ method, className = "h-10 w-14" }: { method: string; className?: string }) {
  if (method === "paypal") return (
    <svg viewBox="0 0 56 40" className={className} aria-hidden>
      <rect x="1" y="1" width="54" height="38" rx="9" fill="currentColor" opacity=".06" stroke="currentColor" strokeOpacity=".15" />
      <g className="pm-float">
        <path d="M22 9h9c5 0 7.5 3 6.6 7.4C36.7 21 33.4 23 29 23h-3l-1.6 8H19z" fill="#003087" />
        <path d="M25.5 13h8c4.4 0 6.6 2.7 5.8 6.6-.8 4-3.7 5.8-7.6 5.8h-2.6l-1.4 6.6h-4.8z" fill="#0070e0" opacity=".9" />
      </g>
    </svg>
  );
  if (method === "mobile_money" || method === "fedapay") return (
    <svg viewBox="0 0 56 40" className={className} aria-hidden>
      <rect x="1" y="1" width="54" height="38" rx="9" fill="currentColor" opacity=".06" stroke="currentColor" strokeOpacity=".15" />
      <rect x="21" y="7" width="14" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="28" cy="29" r="1.3" fill="currentColor" />
      <g className="pm-wave" stroke="var(--color-pink)" strokeWidth="2" fill="none" strokeLinecap="round">
        <path d="M39 14a7 7 0 0 1 0 10" /><path d="M43 11a12 12 0 0 1 0 16" opacity=".6" />
        <path d="M17 14a7 7 0 0 0 0 10" /><path d="M13 11a12 12 0 0 0 0 16" opacity=".6" />
      </g>
    </svg>
  );
  return (
    <svg viewBox="0 0 56 40" className={className} aria-hidden>
      <defs><linearGradient id="pm-card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".95" /><stop offset="1" stopColor="var(--color-pink)" /></linearGradient></defs>
      <g className="pm-tilt">
        <rect x="4" y="6" width="48" height="28" rx="5" fill="url(#pm-card)" />
        <rect x="9" y="13" width="9" height="7" rx="1.5" fill="var(--color-background)" opacity=".85" />
        <rect x="9" y="25" width="22" height="2.5" rx="1.2" fill="var(--color-background)" opacity=".7" />
        <circle cx="41" cy="25" r="4" fill="var(--color-background)" opacity=".55" /><circle cx="45" cy="25" r="4" fill="var(--color-background)" opacity=".35" />
      </g>
      <rect x="4" y="6" width="10" height="28" fill="var(--color-background)" opacity=".25" className="pm-shine" />
    </svg>
  );
}
