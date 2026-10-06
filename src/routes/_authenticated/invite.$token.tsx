import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/_authenticated/invite/$token")({
  head: () => ({ meta: [{ title: "Invitation — Vitrelo" }, { name: "description", content: "Rejoindre une équipe sur Vitrelo." }, { property: "og:title", content: "Invitation — Vitrelo" }, { property: "og:description", content: "Rejoindre une équipe." }] }),
  component: Invite,
});

function Invite() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function accept() {
    setBusy(true);
    const { data, error } = await db.rpc("accept_invitation", { p_token: token });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    navigate({ to: "/app/$slug", params: { slug: (data as { slug: string }).slug } });
  }
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-5 text-center">
        <Logo />
        <h1 className="text-2xl font-semibold text-foreground">Vous avez été invité à rejoindre une équipe</h1>
        <Button className="w-full" onClick={accept} disabled={busy}>Accepter l'invitation</Button>
      </div>
    </div>
  );
}
