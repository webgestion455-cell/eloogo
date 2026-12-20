import { useRef, useState } from "react";
import { Mic } from "lucide-react";
import { listenOnce, voiceSupport } from "@/modules/shop/voice";
import { useShop } from "@/modules/shop/shop-context";

/** Dictation button for a form field. It is hidden when speech recognition is unavailable. */
export function DictateButton({ onText }: { onText: (text: string) => void }) {
  const { t, bcp47 } = useShop();
  const [live, setLive] = useState(false);
  const session = useRef<{ stop: () => void } | null>(null);
  if (typeof window !== "undefined" && !voiceSupport().stt) return null;
  const toggle = () => {
    if (live) {
      session.current?.stop();
      return;
    }
    setLive(true);
    session.current = listenOnce(bcp47, {
      onFinal: (text) => onText(text.replace(/\.$/, "")),
      onError: () => setLive(false),
      onEnd: () => setLive(false),
    });
    if (!session.current) setLive(false);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className="eg-mic h-12 w-12 shrink-0"
      data-live={live}
      aria-pressed={live}
      aria-label={t("dictate")}
    >
      <Mic className="h-5 w-5" aria-hidden />
    </button>
  );
}
