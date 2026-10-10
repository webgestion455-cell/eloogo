/**
 * Hand-built animated SVG illustrations (Lottie-style motion, no emoji, no extra runtime).
 * All colors come from theme tokens via currentColor / CSS variables.
 */
const pink = "var(--color-pink)";

export function AuthOrb({ className = "h-28 w-28" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <circle cx="60" cy="60" r="34" fill="none" stroke={pink} strokeWidth="1.5" className="svg-ring" />
      <circle cx="60" cy="60" r="34" fill="none" stroke={pink} strokeWidth="1.5" className="svg-ring" style={{ animationDelay: "1.1s" }} />
      <g className="svg-spin"><circle cx="60" cy="14" r="3" fill={pink} /><circle cx="106" cy="60" r="2" fill="currentColor" opacity=".5" /></g>
      <rect x="38" y="52" width="44" height="34" rx="8" fill="currentColor" className="svg-pop" />
      <path d="M46 52v-8a14 14 0 0 1 28 0v8" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" className="svg-draw" style={{ ["--len" as string]: 70 }} />
      <circle cx="60" cy="67" r="4" fill={pink} className="svg-pop" style={{ animationDelay: ".5s" }} />
      <path d="M60 71v6" stroke={pink} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function MailFly({ className = "h-24 w-24" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={`svg-float ${className}`} aria-hidden>
      <circle cx="60" cy="60" r="46" fill={pink} opacity=".12" />
      <rect x="26" y="38" width="68" height="46" rx="8" fill="none" stroke="currentColor" strokeWidth="3" className="svg-draw" style={{ ["--len" as string]: 240 }} />
      <path d="M28 42l32 24 32-24" fill="none" stroke={pink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="svg-draw" style={{ ["--len" as string]: 90, animationDelay: ".4s" }} />
      <g className="svg-spin"><circle cx="60" cy="10" r="2.5" fill={pink} /></g>
    </svg>
  );
}

export function StatusAnim({ status, className = "h-36 w-36" }: { status: "success" | "error" | "pending" | "cancel"; className?: string }) {
  const color = status === "success" ? "var(--color-success)" : status === "error" ? "var(--color-destructive)" : status === "cancel" ? "var(--color-muted-foreground)" : pink;
  return (
    <svg viewBox="0 0 140 140" className={className} aria-hidden style={{ perspective: 400 }}>
      <circle cx="70" cy="70" r="52" fill="none" stroke={color} strokeWidth="2" className="svg-ring" />
      <circle cx="70" cy="70" r="52" fill="none" stroke={color} strokeWidth="2" className="svg-ring" style={{ animationDelay: "1.1s" }} />
      <circle cx="70" cy="70" r="44" fill={color} className="svg-pop" />
      {status === "success" && <path d="M50 71l14 14 28-30" fill="none" stroke="white" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" className="svg-draw" style={{ ["--len" as string]: 80, animationDelay: ".45s" }} />}
      {status === "error" && <><path d="M54 54l32 32" stroke="white" strokeWidth="8" strokeLinecap="round" className="svg-draw" style={{ ["--len" as string]: 50, animationDelay: ".45s" }} /><path d="M86 54L54 86" stroke="white" strokeWidth="8" strokeLinecap="round" className="svg-draw" style={{ ["--len" as string]: 50, animationDelay: ".7s" }} /></>}
      {status === "cancel" && <path d="M52 70h36" stroke="white" strokeWidth="8" strokeLinecap="round" className="svg-draw" style={{ ["--len" as string]: 40, animationDelay: ".45s" }} />}
      {status === "pending" && <g className="svg-spin-fast"><path d="M70 42a28 28 0 0 1 28 28" fill="none" stroke="white" strokeWidth="8" strokeLinecap="round" /></g>}
      <g className="svg-spin"><circle cx="70" cy="8" r="3" fill={color} /><circle cx="132" cy="70" r="2" fill="currentColor" opacity=".4" /></g>
    </svg>
  );
}

/** Small animated sector glyph used on cards (draws itself in). */
export function DrawIcon({ d, className = "h-10 w-10" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} className="svg-draw" style={{ ["--len" as string]: 120 }} />
    </svg>
  );
}

export function Maintenance({ className = "h-32 w-32" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <g className="svg-spin"><circle cx="60" cy="60" r="30" fill="none" stroke="currentColor" strokeWidth="10" strokeDasharray="12 8" /></g>
      <circle cx="60" cy="60" r="14" fill={pink} className="svg-pop" />
      <circle cx="60" cy="60" r="46" fill="none" stroke={pink} strokeWidth="1.5" className="svg-ring" />
    </svg>
  );
}
