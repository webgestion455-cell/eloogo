import { COUNTRIES } from "@/lib/countries";

export type FedaPayNetworkBrand =
  | "mtn" | "moov" | "celtiis" | "coris" | "bmo"
  | "orange" | "wave" | "free" | "airtel" | "togocel";

export type FedaPayCountryMethods = {
  code: string;
  label: string;
  networks: FedaPayNetworkBrand[];
};

const METHODS: Record<string, FedaPayCountryMethods> = {
  BJ: { code: "BJ", label: "Bénin", networks: ["mtn", "moov", "celtiis", "coris", "bmo"] },
  CI: { code: "CI", label: "Côte d’Ivoire", networks: ["mtn", "moov", "orange", "wave"] },
  NE: { code: "NE", label: "Niger", networks: ["airtel"] },
  SN: { code: "SN", label: "Sénégal", networks: ["orange", "wave", "free"] },
  TG: { code: "TG", label: "Togo", networks: ["moov", "togocel"] },
  ML: { code: "ML", label: "Mali", networks: ["orange"] },
  BF: { code: "BF", label: "Burkina Faso", networks: ["moov", "orange"] },
  GN: { code: "GN", label: "Guinée", networks: ["mtn"] },
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Returns only the Mobile Money rails documented for the tenant's country. */
export function getFedaPayCountryMethods(country?: string | null, phone?: string | null): FedaPayCountryMethods | null {
  const raw = String(country ?? "").trim();
  if (raw) {
    const value = normalize(raw);
    const direct = METHODS[value.toUpperCase()];
    if (direct) return direct;
    const byName = Object.values(METHODS).find((item) => normalize(item.label) === value
      || (item.code === "BJ" && ["benin", "republicofbenin"].includes(value))
      || (item.code === "CI" && ["cotedivoire", "ivorycoast"].includes(value))
      || (item.code === "SN" && ["senegal", "republicofsenegal"].includes(value))
      || (item.code === "TG" && ["togo", "togolese"].includes(value))
      || (item.code === "NE" && ["niger", "republicofniger"].includes(value))
      || (item.code === "ML" && ["mali"].includes(value))
      || (item.code === "BF" && ["burkinafaso"].includes(value))
      || (item.code === "GN" && ["guinee", "guinea"].includes(value)));
    return byName ?? null;
  }
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  const countryFromPhone = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length)
    .find((item) => digits.startsWith(item.dial));
  return countryFromPhone ? METHODS[countryFromPhone.code] ?? null : null;
}
