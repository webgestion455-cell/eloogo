/**
 * Payment return URLs must be controlled by the server, never by a browser-supplied origin.
 * Configure APP_URL (or PUBLIC_APP_URL) to the canonical public application URL in production.
 */
export function trustedAppOrigin(): string {
  const configured = process.env["APP_URL"] ?? process.env["PUBLIC_APP_URL"] ?? "https://eloogo.app";
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new Error("invalid_app_url");
  }
  const isLocalHttp = url.protocol === "http:" && url.hostname === "localhost";
  if (url.protocol !== "https:" && !isLocalHttp) {
    throw new Error("invalid_app_url");
  }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new Error("invalid_app_url");
  }
  return url.origin;
}
