import { useEffect, useRef } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ShopProvider, useShop } from "@/modules/shop/shop-context";
import { isFullySupported } from "@/modules/shop/languages";
import { ShopStyles, SHOP_FONT_LINKS } from "@/components/shop/ShopStyles";
import { ShopBottomNav, ShopFooter, ShopHeader } from "@/components/shop/Chrome";
import { VoiceAssistant, type VoiceAssistantHandle } from "@/components/shop/VoiceAssistant";

export const Route = createFileRoute("/shop")({
  head: () => ({
    meta: [
      { title: "ElooGo Marketplace — Achetez avec la voix" },
      {
        name: "description",
        content:
          "Des boutiques vérifiées en Afrique de l’Ouest, des prix clairs et un assistant vocal en français et en anglais.",
      },
      { name: "theme-color", content: "#0b1220" },
    ],
    links: SHOP_FONT_LINKS,
  }),
  component: ShopLayout,
});

function Frame() {
  const { t, langCode } = useShop();
  const voice = useRef<VoiceAssistantHandle>(null);
  useEffect(() => {
    const open = () => voice.current?.open();
    window.addEventListener("shop:open-voice", open);
    return () => window.removeEventListener("shop:open-voice", open);
  }, []);
  return (
    <div className="eg">
      <ShopStyles />
      <a className="eg-skip" href="#main">
        {t("skip")}
      </a>
      <ShopHeader />
      {!isFullySupported(langCode) ? (
        <div
          role="status"
          className="px-4 py-3 text-center text-sm font-semibold"
          style={{ background: "var(--gold-soft)" }}
        >
          {t("lang_pending_title")} — {t("lang_pending_text")}
        </div>
      ) : null}
      <main id="main" className="min-h-[60vh]">
        <Outlet />
      </main>
      <ShopFooter />
      <div className="hidden md:block">
        <button
          type="button"
          onClick={() => voice.current?.open()}
          className="eg-mic fixed bottom-6 right-6 z-40 h-16 w-16 shadow-2xl"
          aria-label={t("hero_cta_voice")}
        >
          <span className="sr-only">{t("hero_cta_voice")}</span>
          <svg
            viewBox="0 0 24 24"
            width="28"
            height="28"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <rect x="9" y="2" width="6" height="12" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
          </svg>
        </button>
      </div>
      <ShopBottomNav onVoice={() => voice.current?.open()} />
      <VoiceAssistant ref={voice} />
    </div>
  );
}

function ShopLayout() {
  return (
    <ShopProvider>
      <Frame />
    </ShopProvider>
  );
}
