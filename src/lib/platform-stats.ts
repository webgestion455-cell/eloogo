import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";

export type PlatformStats = { businesses: number; published_sites: number; sectors: number; orders: number };

/** Compteurs agrégés en direct pour le site marketing (aucune donnée d'entreprise, aucun montant). */
export function usePlatformStats() {
  return useQuery({
    queryKey: ["public_platform_stats"],
    queryFn: async () => {
      const { data, error } = await db.rpc("get_public_platform_stats");
      if (error) throw error;
      return data as PlatformStats;
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}
