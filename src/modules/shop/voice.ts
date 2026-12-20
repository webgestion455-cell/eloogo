/** Thin wrappers around the browser Web Speech API (recognition + synthesis). Client-side only. */

type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function voiceSupport(): { stt: boolean; tts: boolean } {
  return {
    stt: recognitionCtor() !== null,
    tts:
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof SpeechSynthesisUtterance !== "undefined",
  };
}

export type ListenHandlers = {
  onInterim?: (text: string) => void;
  onFinal: (text: string) => void;
  onError?: (code: string) => void;
  onEnd?: () => void;
};

export function listenOnce(bcp47: string, handlers: ListenHandlers): { stop: () => void } | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = bcp47;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.continuous = false;
  let delivered = false;
  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const transcript = String(result?.[0]?.transcript ?? "").trim();
      if (!transcript) continue;
      if (result.isFinal) {
        delivered = true;
        handlers.onFinal(transcript);
      } else interim += `${transcript} `;
    }
    if (interim && !delivered) handlers.onInterim?.(interim.trim());
  };
  recognition.onerror = (event) => handlers.onError?.(String(event?.error ?? "error"));
  recognition.onend = () => handlers.onEnd?.();
  try {
    recognition.start();
  } catch {
    handlers.onError?.("start-failed");
    return null;
  }
  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    },
  };
}

function pickVoice(bcp47: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const base = bcp47.split("-")[0]?.toLowerCase() ?? "";
  return (
    voices.find((v) => v.lang.toLowerCase() === bcp47.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(base)) ??
    null
  );
}

/** Speaks only when a voice for the requested language exists, so a wrong accent is never used silently. */
export function speak(text: string, bcp47: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!voiceSupport().tts) return resolve(false);
    const voice = pickVoice(bcp47);
    if (!voice) return resolve(false);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.95;
    utterance.onend = () => resolve(true);
    utterance.onerror = () => resolve(false);
    window.speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking(): void {
  if (voiceSupport().tts) window.speechSynthesis.cancel();
}
export function hasVoiceFor(bcp47: string): boolean {
  return voiceSupport().tts && pickVoice(bcp47) !== null;
}
