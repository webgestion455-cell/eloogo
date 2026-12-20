import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import { routeTree } from "./routeTree.gen";

function getCspNonce(): string | undefined {
  if (typeof window !== "undefined") {
    return document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.content;
  }
  const context = getGlobalStartContext() as unknown as { cspNonce?: string } | undefined;
  return context?.cspNonce;
}

const MARKETPLACE_HOST = "marketplace.eloogo.app";
const SHOP_PREFIX = "/shop";

/** On marketplace.eloogo.app the storefront lives at the root; internally it is served under /shop. */
const marketplaceRewrite = {
  input: ({ url }: { url: URL }) => {
    if (url.hostname !== MARKETPLACE_HOST) return url;
    const path = url.pathname;
    if (
      path.startsWith("/api/") ||
      path.startsWith("/_") ||
      path === SHOP_PREFIX ||
      path.startsWith(SHOP_PREFIX + "/")
    )
      return url;
    url.pathname = SHOP_PREFIX + (path === "/" ? "" : path);
    return url;
  },
  output: ({ url }: { url: URL }) => {
    if (url.hostname !== MARKETPLACE_HOST) return url;
    if (url.pathname === SHOP_PREFIX || url.pathname.startsWith(SHOP_PREFIX + "/"))
      url.pathname = url.pathname.slice(SHOP_PREFIX.length) || "/";
    return url;
  },
};

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Refresh only queries explicitly marked liveUpdates: true. Polling updates query data
        // without reloading the document or resetting local form/composer state.
        refetchInterval: (query) => (query.meta?.liveUpdates === true ? 5_000 : false),
        refetchIntervalInBackground: true,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    rewrite: marketplaceRewrite,
    ssr: { nonce: getCspNonce() },
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    defaultViewTransition: false,
  });

  return router;
};
