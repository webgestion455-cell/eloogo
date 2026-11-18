/** Resolves the conversation display name without exposing the recipient's full email address. */
export function resolveCustomerDisplayName(name: string | null | undefined, email: string | null | undefined): string {
  const provided = String(name ?? "").replace(/[<>\\r\\n\"]/g, " ").trim().slice(0, 120);
  if (provided) return provided;
  const address = String(email ?? "").trim().toLowerCase();
  const localPart = address.includes("@") ? address.slice(0, address.indexOf("@")) : "";
  return localPart.replace(/[<>\\r\\n\"]/g, " ").trim().slice(0, 120) || "Client";
}
