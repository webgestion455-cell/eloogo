import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "Récupération du compte — ElooGo" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: ResetPasswordRedirect,
});

function ResetPasswordRedirect() {
  const navigate = useNavigate();
  useEffect(() => { navigate({ to: "/auth", search: { mode: "forgot" }, replace: true }); }, [navigate]);
  return <main className="flex min-h-screen items-center justify-center p-6"><p className="text-sm text-muted-foreground">Redirection vers la récupération sécurisée ElooGo…</p></main>;
}
