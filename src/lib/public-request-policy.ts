export type PublicRequestKind = "lead" | "appointment" | "booking" | "student" | "custom_order";

const ALLOWED_PUBLIC_REQUESTS: Record<string, readonly PublicRequestKind[]> = {
  school: ["student", "lead"],
  clinic: ["appointment", "lead"],
  hotel: ["booking", "lead"],
  construction: ["lead"],
  commerce: ["lead"],
  fashion: ["custom_order", "lead"],
  restaurant: ["lead"],
};

export function isPublicRequestAllowedForSector(sector: string, kind: PublicRequestKind): boolean {
  return (ALLOWED_PUBLIC_REQUESTS[sector] ?? ["lead"]).includes(kind);
}

/** A lexical guard only; the server also enforces the business range 1–365. */
export const PUBLIC_NIGHTS_PATTERN = /^\d{1,3}$/;
