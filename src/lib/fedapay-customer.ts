import { COUNTRIES } from "@/lib/countries";

export type FedaPayPhone = { number: string; country: string };

function normalizeText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase();
}

/** Converts the tenant's stored contact number to FedaPay's required E.164 + ISO-country shape. */
export function resolveFedaPayPhone(rawPhone: string | null | undefined, countryName?: string | null): FedaPayPhone | null {
  const raw = String(rawPhone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;

  const wanted = normalizeText(String(countryName ?? ""));
  const namedCountry = COUNTRIES.find((country) =>
    normalizeText(country.name) === wanted || normalizeText(country.code) === wanted
  );
  const international = raw.startsWith("+") || raw.startsWith("00");
  const phoneDigits = raw.startsWith("00") ? digits.slice(2) : digits;
  // Do not label an international number with a different tenant country; the provider rejects this mismatch.
  if (international && namedCountry && !phoneDigits.startsWith(namedCountry.dial)) return null;
  let country = namedCountry ?? [...COUNTRIES]
    .filter((candidate) => phoneDigits.startsWith(candidate.dial))
    .sort((a, b) => b.dial.length - a.dial.length)[0];

  let e164: string;
  if (international) {
    e164 = `+${phoneDigits}`;
  } else if (namedCountry) {
    const local = phoneDigits.startsWith(namedCountry.dial)
      ? phoneDigits.slice(namedCountry.dial.length)
      : phoneDigits.replace(/^0+/, "");
    e164 = `+${namedCountry.dial}${local}`;
  } else if (country) {
    e164 = `+${phoneDigits}`;
  } else {
    return null;
  }

  if (!country) {
    country = [...COUNTRIES]
      .filter((candidate) => phoneDigits.startsWith(candidate.dial))
      .sort((a, b) => b.dial.length - a.dial.length)[0];
  }
  if (!country) return null;
  const normalizedDigits = e164.replace(/\D/g, "");
  const minimumDigits = country.dial === "1" ? 11 : country.dial.length + 7;
  if (normalizedDigits.length < minimumDigits || normalizedDigits.length > 15) return null;
  return { number: e164, country: country.code.toLowerCase() };
}

/** Prefer the workspace billing contact; use the authenticated user's international phone only as a fallback. */
export function resolveFedaPayCustomerPhone(
  tenantPhone: string | null | undefined,
  tenantCountry: string | null | undefined,
  userPhone: string | null | undefined,
): FedaPayPhone | null {
  return resolveFedaPayPhone(tenantPhone, tenantCountry) ?? resolveFedaPayPhone(userPhone, null);
}
