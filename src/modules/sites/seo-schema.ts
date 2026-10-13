export type PublicSeoTenant = {
  sector: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
};

const SECTOR_SCHEMA_TYPES: Record<string, string> = {
  restaurant: "Restaurant",
  school: "School",
  clinic: "MedicalClinic",
  hotel: "Hotel",
  construction: "GeneralContractor",
  commerce: "Store",
};

export function buildSectorStructuredData(tenant: PublicSeoTenant) {
  const postalAddress = [tenant.address, tenant.city, tenant.country].some((part) => Boolean(part?.trim()))
    ? {
        "@type": "PostalAddress",
        ...(tenant.address?.trim() ? { streetAddress: tenant.address.trim() } : {}),
        ...(tenant.city?.trim() ? { addressLocality: tenant.city.trim() } : {}),
        ...(tenant.country?.trim() ? { addressCountry: tenant.country.trim() } : {}),
      }
    : undefined;

  return {
    "@context": "https://schema.org",
    "@type": SECTOR_SCHEMA_TYPES[tenant.sector] ?? "Organization",
    name: tenant.name,
    ...(tenant.phone?.trim() ? { telephone: tenant.phone.trim() } : {}),
    ...(tenant.email?.trim() ? { email: tenant.email.trim() } : {}),
    ...(postalAddress ? { address: postalAddress } : {}),
    ...(tenant.sector === "restaurant" ? { acceptsReservations: true } : {}),
  };
}
