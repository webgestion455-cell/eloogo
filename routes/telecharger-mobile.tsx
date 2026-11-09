import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/telecharger-mobile")({
  beforeLoad: () => {
    throw redirect({ to: "/download" });
  },
});
