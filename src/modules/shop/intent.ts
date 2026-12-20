/**
 * Rule-based commerce intent parser for French and English utterances.
 * This is deliberately simple and deterministic: it is not a language model, and it is only
 * used for languages whose speech recognition has been validated (French and English).
 */
import type { ShopLang } from "./languages";

export type Intent =
  | { type: "search"; query: string }
  | { type: "select"; index: number }
  | { type: "add"; quantity?: number }
  | { type: "quantity"; quantity: number }
  | { type: "cart" }
  | { type: "checkout" }
  | { type: "confirm" }
  | { type: "cancel" }
  | { type: "repeat" }
  | { type: "track" }
  | { type: "help" }
  | { type: "unknown" };

const NUMBER_WORDS: Record<string, number> = {
  un: 1,
  une: 1,
  premier: 1,
  première: 1,
  premiere: 1,
  one: 1,
  first: 1,
  deux: 2,
  deuxième: 2,
  deuxieme: 2,
  second: 2,
  seconde: 2,
  two: 2,
  trois: 3,
  troisième: 3,
  troisieme: 3,
  three: 3,
  third: 3,
  quatre: 4,
  quatrième: 4,
  quatrieme: 4,
  four: 4,
  fourth: 4,
  cinq: 5,
  cinquième: 5,
  cinquieme: 5,
  five: 5,
  fifth: 5,
  six: 6,
  sixième: 6,
  sixieme: 6,
  sixth: 6,
  sept: 7,
  seven: 7,
  huit: 8,
  eight: 8,
  neuf: 9,
  nine: 9,
  dix: 10,
  ten: 10,
};

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[.,!?;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractNumber(text: string): number | null {
  const digit = /\b(\d{1,3})\b/.exec(text);
  if (digit?.[1]) return Number(digit[1]);
  for (const word of text.split(" ")) {
    const value = NUMBER_WORDS[word];
    if (value) return value;
  }
  return null;
}

const SEARCH_PREFIX =
  /^(?:je (?:veux|voudrais|souhaite|cherche|recherche|dois acheter)(?: acheter| trouver| commander)?|cherche|recherche|trouve(?:-moi)?|montre(?:-moi)?|acheter|il me faut|i (?:want|would like|need|am looking for|'m looking for)(?: to buy| to find)?|search(?: for)?|find(?: me)?|show me|looking for|buy)\s+/;
const ARTICLES =
  /^(?:(?:une|un|des|du|de la|de l'|de|la|le|les|l'|paire de|paires de|a pair of|pair of|a|an|some|the|any)\s+)+/;

export function parseIntent(raw: string, _lang: ShopLang): Intent {
  const text = normalize(raw);
  if (!text) return { type: "unknown" };

  if (
    /^(?:oui|ok|okay|d'accord|dac|je confirme|confirme|confirmer|c'est bon|yes|yeah|sure|confirm|i confirm)\b/.test(
      text,
    )
  )
    return { type: "confirm" };
  if (/^(?:non|annule|annuler|stop|laisse tomber|no|cancel|never mind)\b/.test(text))
    return { type: "cancel" };
  if (
    /\b(?:répète|repete|répéter|repeter|encore une fois|repeat|say that again|again)\b/.test(text)
  )
    return { type: "repeat" };
  if (/\b(?:aide|aidez|help|que puis-je|what can i)\b/.test(text)) return { type: "help" };
  if (
    /\b(?:où est mon colis|ou est mon colis|où en est ma commande|ou en est ma commande|suivi|suivre|ma commande|mon colis|where is my|track|my order|my parcel)\b/.test(
      text,
    )
  )
    return { type: "track" };
  if (
    /\b(?:commander|passer (?:la |ma )?commande|payer|valider|checkout|check out|pay|place (?:the |my )?order|proceed)\b/.test(
      text,
    )
  )
    return { type: "checkout" };
  if (
    /\b(?:ajoute|ajouter|ajoutez|mets|mettre|prends|prendre|je prends|add|i'll take|i will take|put)\b/.test(
      text,
    )
  ) {
    const quantity = extractNumber(text);
    return quantity ? { type: "add", quantity } : { type: "add" };
  }
  if (/\b(?:panier|cart|basket|bag)\b/.test(text)) return { type: "cart" };

  const quantityMatch =
    /\b(?:quantité|quantite|quantity|exemplaires?|j'en veux|mets-en|make it|change (?:it )?to)\s+(.+)$/.exec(
      text,
    );
  if (quantityMatch?.[1]) {
    const quantity = extractNumber(quantityMatch[1]);
    if (quantity) return { type: "quantity", quantity };
  }

  const selectMatch =
    /^(?:(?:je veux|je prends|je choisis|choisis|prends|le|la|l'|the|number|numéro|numero|option|modèle|modele|i want|i choose|choose|take)\s+)*(?:(?:le|la|the)\s+)?(?:numéro |numero |number |option )?(\d{1,2}|premier|première|premiere|deuxième|deuxieme|second|seconde|troisième|troisieme|quatrième|quatrieme|cinquième|cinquieme|sixième|sixieme|first|third|fourth|fifth|sixth|un|une|deux|trois|quatre|cinq|six|one|two|three|four|five)(?:\s+(?:modèle|modele|produit|option|one|model|product|please|s'il vous plaît))?$/.exec(
      text,
    );
  if (selectMatch?.[1]) {
    const index = extractNumber(selectMatch[1]);
    if (index) return { type: "select", index };
  }

  const stripped = text.replace(SEARCH_PREFIX, "").replace(ARTICLES, "").trim();
  if (stripped.length >= 2) return { type: "search", query: stripped };
  return { type: "unknown" };
}
