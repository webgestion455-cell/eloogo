/** Money and media helpers for the ElooGo Marketplace storefront. */
export function formatMoney(
  minor: string | number | bigint,
  currency: string,
  locale = "fr-FR",
): string {
  const iso = /^[A-Z]{3}$/.test(currency) ? currency : "XOF";
  const digits =
    new Intl.NumberFormat(locale, { style: "currency", currency: iso }).resolvedOptions()
      .maximumFractionDigits ?? 0;
  const amount = Number(minor) / 10 ** digits;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: iso,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export const SHOP_COUNTRIES = [
  { code: "BJ", fr: "Bénin", en: "Benin" },
  { code: "TG", fr: "Togo", en: "Togo" },
  { code: "CI", fr: "Côte d’Ivoire", en: "Côte d’Ivoire" },
  { code: "SN", fr: "Sénégal", en: "Senegal" },
  { code: "BF", fr: "Burkina Faso", en: "Burkina Faso" },
  { code: "ML", fr: "Mali", en: "Mali" },
  { code: "NE", fr: "Niger", en: "Niger" },
] as const;
export type ShopCountryCode = (typeof SHOP_COUNTRIES)[number]["code"];

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "E"
  );
}
