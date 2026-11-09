import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";

export type Region = "africa" | "europe" | "north_america" | "world";
export const REGIONS: { id: Region; label: string; currency: string }[] = [
  { id: "africa", label: "Afrique (FCFA)", currency: "XOF" },
  { id: "europe", label: "Europe (€)", currency: "EUR" },
  { id: "north_america", label: "Amérique du Nord ($)", currency: "USD" },
  { id: "world", label: "Reste du monde ($)", currency: "USD" },
];

/** Guess the visitor's region from their time zone (no permission or IP lookup needed). */
export function detectRegion(): Region {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    if (tz.startsWith("Africa/")) return "africa";
    if (tz.startsWith("Europe/")) return "europe";
    if (/^America\/(New_York|Chicago|Denver|Los_Angeles|Toronto|Vancouver|Phoenix|Detroit|Montreal|Edmonton|Halifax|Winnipeg|Anchorage)/.test(tz)) return "north_america";
  } catch { /* ignore */ }
  return "world";
}

export function useRegion() {
  const [region, setRegion] = useState<Region>("world");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let selected = detectRegion();
    try {
      const saved = localStorage.getItem("eg-region") as Region | null;
      if (saved && REGIONS.some((item) => item.id === saved)) selected = saved;
    } catch { /* Private browsing can disable local storage; use detected region. */ }
    setRegion(selected);
    setReady(true);
  }, []);
  return [region, (r: Region) => {
    try { localStorage.setItem("eg-region", r); } catch { /* The choice still applies for this session. */ }
    setRegion(r);
  }, ready] as const;
}

export type PlanPrice = { plan_code: string; region: Region; currency: string; monthly: number; yearly: number };
export function usePlanPrices() {
  return useQuery({ queryKey: ["plan_prices"], queryFn: async () => ((await db.from("plan_prices").select("*")).data ?? []) as PlanPrice[], staleTime: 300_000 });
}

export function formatPrice(n: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: currency === "XOF" ? 0 : n % 1 ? 2 : 0 }).format(n);
}

/** Payment methods proposed per region for subscriptions. */
export function methodsFor(region: Region) {
  // Only show Mobile Money where the current provider adapters and merchant coverage exist.
  return region === "africa" ? ["mobile_money"] : [];
}
