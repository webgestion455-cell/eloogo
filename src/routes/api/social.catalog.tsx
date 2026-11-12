import { createFileRoute } from "@tanstack/react-router";
import { catalogFeed } from "./social";

export const Route = createFileRoute("/api/social/catalog")({
  server: { handlers: { GET: async ({ request }) => catalogFeed(request) } },
});