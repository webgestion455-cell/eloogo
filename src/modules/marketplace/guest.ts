let volatileGuestToken = "";

/** Stable guest identity for cart and checkout, even when browser storage is blocked. */
export function marketplaceGuestToken(): string {
  const key = "eloogo_marketplace_guest";
  try {
    const saved = window.localStorage.getItem(key) || "";
    if (/^[A-Za-z0-9_-]{32,160}$/.test(saved)) return saved;
  } catch {
    // Private browsing or strict privacy settings may block localStorage.
  }
  if (!volatileGuestToken) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    volatileGuestToken = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  }
  try {
    window.localStorage.setItem(key, volatileGuestToken);
  } catch {
    // Keep the token in this shared module for the current app session.
  }
  return volatileGuestToken;
}
