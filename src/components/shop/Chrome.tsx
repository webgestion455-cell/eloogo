import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, Home, Languages, Mic, Search, ShoppingBag } from "lucide-react";
import { useShop } from "@/modules/shop/shop-context";
import { LANGUAGES } from "@/modules/shop/languages";

export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="grid place-items-center font-extrabold"
      style={{
        width: size,
        height: size,
        borderRadius: size / 3,
        background: "linear-gradient(135deg,#f1d78f,#d4a64a)",
        color: "#0b1220",
        fontSize: size * 0.5,
      }}
    >
      E
    </span>
  );
}

function LanguageMenu() {
  const { langCode, setLangCode } = useShop();
  const current = LANGUAGES.find((l) => l.code === langCode) ?? LANGUAGES[0]!;
  return (
    <details className="relative">
      <summary
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border px-3 text-sm font-semibold"
        style={{ borderColor: "var(--line)", background: "#fff" }}
        aria-label="Language / Langue"
      >
        <Languages className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">{current.native}</span>
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </summary>
      <ul
        className="absolute right-0 z-50 mt-2 max-h-[70vh] w-64 overflow-auto rounded-2xl border bg-white p-2 shadow-2xl"
        style={{ borderColor: "var(--line)" }}
      >
        {LANGUAGES.map((language) => (
          <li key={language.code}>
            <button
              type="button"
              onClick={(event) => {
                setLangCode(language.code);
                (
                  event.currentTarget.closest("details") as HTMLDetailsElement | null
                )?.removeAttribute("open");
              }}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-[var(--gold-soft)]"
            >
              <span className="font-semibold">{language.native}</span>
              {language.code === langCode ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : language.ui === "pending" ? (
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                  style={{ background: "var(--gold-soft)" }}
                >
                  validation
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ShopHeader() {
  const { t, cartCount } = useShop();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    void navigate({ to: "/shop", search: q ? { q } : {} });
  };
  return (
    <header className="eg-glass sticky top-0 z-40 border-b" style={{ borderColor: "var(--line)" }}>
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link to="/shop" className="flex items-center gap-2.5" aria-label="ElooGo Marketplace">
          <LogoMark />
          <span className="leading-none">
            <span className="eg-display block text-xl font-bold">ElooGo</span>
            <span
              className="block text-[10px] font-bold uppercase tracking-[.22em]"
              style={{ color: "var(--gold)" }}
            >
              {t("brand")}
            </span>
          </span>
        </Link>
        <form onSubmit={submit} role="search" className="relative ml-2 hidden flex-1 md:block">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2"
            style={{ color: "var(--muted)" }}
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search_placeholder")}
            aria-label={t("search_placeholder")}
            className="eg-input pl-12"
            style={{ borderRadius: 999 }}
          />
        </form>
        <div className="ml-auto flex items-center gap-2">
          <LanguageMenu />
          <Link
            to="/shop/cart"
            className="relative grid h-11 w-11 place-items-center rounded-full eg-ink-btn"
            aria-label={t("nav_cart")}
          >
            <ShoppingBag className="h-5 w-5" aria-hidden />
            {cartCount > 0 ? (
              <span
                className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-extrabold"
                style={{ background: "var(--gold)", color: "var(--ink)" }}
              >
                {cartCount}
              </span>
            ) : null}
          </Link>
        </div>
      </div>
      <form onSubmit={submit} role="search" className="px-4 pb-3 md:hidden">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2"
            style={{ color: "var(--muted)" }}
            aria-hidden
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search_placeholder")}
            aria-label={t("search_placeholder")}
            className="eg-input pl-12"
            style={{ borderRadius: 999 }}
          />
        </div>
      </form>
    </header>
  );
}

export function ShopFooter() {
  const { t } = useShop();
  return (
    <footer className="mt-20 text-white" style={{ background: "var(--ink)" }}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-12 pb-32 sm:px-6 md:flex-row md:items-center md:justify-between md:pb-12">
        <div className="flex items-center gap-3">
          <LogoMark size={40} />
          <p className="max-w-sm text-sm text-white/70">{t("footer_text")}</p>
        </div>
        <nav
          className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-white/80"
          aria-label="Footer"
        >
          <a href="https://eloogo.app">{t("footer_main")}</a>
          <a href="https://eloogo.app/marketplace/sell">{t("nav_sell")}</a>
          <a href="https://eloogo.app/assistance">{t("footer_support")}</a>
          <a href="https://eloogo.app/privacy">{t("footer_privacy")}</a>
          <a href="https://eloogo.app/terms">{t("footer_terms")}</a>
        </nav>
      </div>
    </footer>
  );
}

/** Large, icon-first mobile navigation for people who rely on pictograms. */
export function ShopBottomNav({ onVoice }: { onVoice: () => void }) {
  const { t, cartCount } = useShop();
  const item = "flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-bold";
  return (
    <nav
      className="eg-glass fixed inset-x-0 bottom-0 z-40 border-t md:hidden"
      style={{ borderColor: "var(--line)", paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-label="Navigation"
    >
      <div className="mx-auto flex max-w-md items-end px-2">
        <Link to="/shop" className={item}>
          <Home className="h-6 w-6" aria-hidden />
          {t("nav_home")}
        </Link>
        <button
          type="button"
          onClick={onVoice}
          className="-mt-6 flex flex-1 flex-col items-center gap-1 pb-2 text-[11px] font-bold"
          aria-label={t("hero_cta_voice")}
        >
          <span className="eg-mic h-16 w-16 shadow-xl">
            <Mic className="h-7 w-7" aria-hidden />
          </span>
        </button>
        <Link to="/shop/cart" className={`${item} relative`}>
          <ShoppingBag className="h-6 w-6" aria-hidden />
          {t("nav_cart")}
          {cartCount > 0 ? (
            <span
              className="absolute right-[28%] top-0 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-extrabold"
              style={{ background: "var(--gold)" }}
            >
              {cartCount}
            </span>
          ) : null}
        </Link>
      </div>
    </nav>
  );
}
