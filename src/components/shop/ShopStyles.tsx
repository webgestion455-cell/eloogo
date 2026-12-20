/** Scoped design tokens and motion for the ElooGo Marketplace (Luxury Tech × Premium Commerce × Inclusive Design). */
export const SHOP_FONT_LINKS = [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" as const },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap",
  },
];

const CSS = `
.eg{--ink:#0b1220;--ink-2:#151e35;--gold:#d4a64a;--gold-2:#f1d78f;--gold-soft:#f7ecd0;--ivory:#fbf8f3;--paper:#ffffff;--line:#e8e1d4;--muted:#667085;--emerald:#0f9d7a;--danger:#c2410c;
 font-family:'Plus Jakarta Sans',ui-sans-serif,system-ui,sans-serif;background:var(--ivory);color:var(--ink);min-height:100dvh;-webkit-font-smoothing:antialiased}
.eg *{box-sizing:border-box}
.eg-display{font-family:'Fraunces',Georgia,serif;letter-spacing:-.02em}
.eg a{color:inherit}
.eg-focus:focus-visible,.eg button:focus-visible,.eg a:focus-visible,.eg input:focus-visible,.eg select:focus-visible,.eg summary:focus-visible{outline:3px solid var(--gold);outline-offset:2px;border-radius:12px}
.eg-skip{position:absolute;left:-999px;top:8px;background:var(--ink);color:#fff;padding:10px 16px;border-radius:12px;z-index:100}
.eg-skip:focus{left:12px}
.eg-hero{position:relative;overflow:hidden;background:radial-gradient(1200px 500px at 85% -10%,rgba(212,166,74,.28),transparent 60%),radial-gradient(800px 400px at -10% 110%,rgba(15,157,122,.22),transparent 60%),linear-gradient(160deg,var(--ink) 0%,var(--ink-2) 100%);color:#fff}
.eg-grid-bg{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px);background-size:44px 44px;mask-image:radial-gradient(ellipse at 70% 30%,#000 0%,transparent 70%)}
.eg-orb{position:absolute;border-radius:999px;filter:blur(60px);opacity:.55;animation:eg-float 14s ease-in-out infinite}
@keyframes eg-float{0%,100%{transform:translate3d(0,0,0)}50%{transform:translate3d(0,-24px,0)}}
@keyframes eg-rise{from{opacity:0;transform:translate3d(0,16px,0)}to{opacity:1;transform:none}}
@keyframes eg-pulse{0%{box-shadow:0 0 0 0 rgba(212,166,74,.55)}100%{box-shadow:0 0 0 26px rgba(212,166,74,0)}}
@keyframes eg-wave{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}
.eg-rise{animation:eg-rise .6s cubic-bezier(.2,.7,.2,1) both}
.eg-gold-btn{background:linear-gradient(135deg,var(--gold-2),var(--gold));color:var(--ink);font-weight:700;box-shadow:0 10px 30px -10px rgba(212,166,74,.7);transition:transform .2s,box-shadow .2s}
.eg-gold-btn:hover{transform:translateY(-2px);box-shadow:0 16px 36px -12px rgba(212,166,74,.85)}
.eg-gold-btn:disabled{opacity:.55;transform:none;cursor:not-allowed}
.eg-ink-btn{background:var(--ink);color:#fff;font-weight:700;transition:transform .2s,background .2s}
.eg-ink-btn:hover{background:var(--ink-2);transform:translateY(-1px)}
.eg-ink-btn:disabled{opacity:.5;cursor:not-allowed;transform:none}
.eg-card{background:var(--paper);border:1px solid var(--line);border-radius:22px;transition:transform .3s cubic-bezier(.2,.7,.2,1),box-shadow .3s,border-color .3s}
.eg-card:hover{transform:translateY(-4px);box-shadow:0 24px 50px -28px rgba(11,18,32,.35);border-color:#dccfae}
.eg-img{overflow:hidden;background:linear-gradient(135deg,#efe6d2,#f7f1e4)}
.eg-img img{width:100%;height:100%;object-fit:cover;transition:transform .7s cubic-bezier(.2,.7,.2,1)}
.eg-card:hover .eg-img img{transform:scale(1.06)}
.eg-chip{border:1px solid var(--line);background:var(--paper);border-radius:999px;padding:10px 16px;font-weight:600;font-size:14px;white-space:nowrap;transition:all .2s}
.eg-chip:hover{border-color:var(--gold)}
.eg-chip[aria-pressed=true]{background:var(--ink);color:#fff;border-color:var(--ink)}
.eg-input{width:100%;min-height:52px;border:1.5px solid var(--line);background:#fff;border-radius:16px;padding:12px 16px;font-size:16px;color:var(--ink)}
.eg-input:focus{border-color:var(--gold);outline:none;box-shadow:0 0 0 4px rgba(212,166,74,.22)}
.eg-label{display:block;font-size:13px;font-weight:700;margin-bottom:6px;color:var(--ink-2)}
.eg-mic{position:relative;display:grid;place-items:center;border-radius:999px;background:linear-gradient(135deg,var(--gold-2),var(--gold));color:var(--ink)}
.eg-mic[data-live=true]{animation:eg-pulse 1.4s infinite}
.eg-bars{display:flex;gap:4px;align-items:center;height:28px}
.eg-bars i{display:block;width:4px;height:100%;border-radius:4px;background:var(--gold);animation:eg-wave 1s ease-in-out infinite}
.eg-bars i:nth-child(2){animation-delay:.12s}.eg-bars i:nth-child(3){animation-delay:.24s}.eg-bars i:nth-child(4){animation-delay:.36s}.eg-bars i:nth-child(5){animation-delay:.48s}
.eg-scroll{scrollbar-width:none}.eg-scroll::-webkit-scrollbar{display:none}
.eg-glass{background:rgba(251,248,243,.82);backdrop-filter:saturate(1.6) blur(16px);-webkit-backdrop-filter:saturate(1.6) blur(16px)}
@media (prefers-reduced-motion:reduce){.eg *{animation:none!important;transition:none!important}}
`;

export function ShopStyles() {
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />;
}
