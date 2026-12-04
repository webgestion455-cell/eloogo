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

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Refresh only queries explicitly marked liveUpdates: true. Polling updates query data
        // without reloading the document or resetting local form/composer state.
        refetchInterval: (query) => query.meta?.liveUpdates === true ? 5_000 : false,
        refetchIntervalInBackground: true,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    ssr: { nonce: getCspNonce() },
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    defaultViewTransition: false,
  });

  return router;
};
