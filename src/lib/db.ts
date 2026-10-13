import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// Loosely typed handle: the schema evolves faster than generated types.
// RLS + SECURITY DEFINER RPCs enforce tenant isolation and permissions server-side.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = supabase as unknown as SupabaseClient<any>;

const ERRORS: Record<string, string> = {
  slug_taken: "Cette adresse est déjà utilisée.",
  forbidden: "Vous n'avez pas la permission d'effectuer cette action.",
  invalid_invitation: "Invitation invalide ou destinée à une autre adresse email.",
  item_unavailable: "Un article n'est plus disponible.",
  invalid_zone: "Choisissez une zone de livraison.",
  below_minimum: "Le minimum de commande pour cette zone n'est pas atteint.",
  missing_contact: "Nom et téléphone obligatoires.",
  full: "Complet à cet horaire, choisissez un autre créneau.",
  past_date: "La date choisie est passée.",
  rate_limited: "Trop de demandes, réessayez dans une minute.",
  restaurant_insufficient_ingredient_stock: "Stock d'ingrédients insuffisant. Vérifiez les quantités et les fiches techniques avant de lancer la préparation.",
  restaurant_ingredient_not_found: "Un ingrédient de cette fiche technique n'est plus disponible.",
  restaurant_cash_shift_required: "Ouvrez une session de caisse avant de confirmer un encaissement.",
  cash_shift_not_open: "Cette session de caisse est déjà clôturée ou introuvable.",
  restaurant_table_not_found: "Cette table n'existe plus dans cet établissement.",
  restaurant_table_capacity_exceeded: "Cette table n'a pas assez de places pour ce groupe.",
  restaurant_table_unavailable: "Cette table est en nettoyage ou hors service.",
  restaurant_table_conflict: "Cette table est déjà réservée sur ce créneau. Choisissez une autre table ou un autre horaire.",
  invalid_closing_cash: "Le montant compté doit être positif ou nul.",
  invalid_name: "Le nom doit contenir entre 2 et 80 caractères.",
  not_authenticated: "Votre session a expiré, reconnectez-vous.",
  too_long: "Un des champs est trop long.",
  sector_unavailable: "Secteur invalide.",
  tenant_suspended: "Cet espace est suspendu.",
  plan_limit_users: "Limite d'utilisateurs de votre plan atteinte. Passez au plan supérieur.",
  plan_limit_domain: "Le domaine personnalisé est inclus à partir du plan Pro.",
};

export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  for (const k of Object.keys(ERRORS)) if (msg.includes(k)) return ERRORS[k];
  return "Une erreur est survenue. Réessayez.";
}

export async function unwrap<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(friendlyError(error));
  return data;
}
