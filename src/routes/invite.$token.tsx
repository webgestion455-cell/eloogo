import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";

/** Compatibility redirect for invitation links issued before tokens moved to URL fragments. */
export const Route = createFileRoute("/invite/$token")({
  head: () => ({ meta: [{ title: "Redirection invitation — ElooGo" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: LegacyInviteRedirect,
});

function LegacyInviteRedirect() {
  const { token } = Route.useParams();
  useEffect(() => {
    window.location.replace("/invite#" + encodeURIComponent(token));
  }, [token]);
  return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-7 w-7 animate-spin" aria-label="Ouverture de l’invitation" /></div>;
}
