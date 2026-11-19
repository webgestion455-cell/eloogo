import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Activity, LoaderCircle } from "lucide-react";
import { db } from "@/lib/db";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({ meta: [{ title: "Espace Agents — ElooGo" }, { name: "robots", content: "noindex" }] }),
  component: LegacySupportRedirect,
});

function LegacySupportRedirect() {
  const access = useQuery({
    queryKey: ["legacy-support-workspace-redirect"],
    queryFn: async () => {
      const [adminResult, staffResult] = await Promise.all([
        db.rpc("claim_platform_admin"),
        db.rpc("my_platform_staff_profile"),
      ]);
      if (adminResult.error) throw adminResult.error;
      if (staffResult.error) throw staffResult.error;
      return { admin: Boolean(adminResult.data), staff: staffResult.data as { active?: boolean } | null };
    },
    retry: 1,
  });
  useEffect(() => {
    if (!access.data) return;
    const legacy = new URLSearchParams(window.location.search).get("section") || "overview";
    const params = new URLSearchParams();
    const conversation = new URLSearchParams(window.location.search).get("conversation");
    const contact = new URLSearchParams(window.location.search).get("contact");
    if (conversation && /^[0-9a-f-]{36}$/i.test(conversation)) params.set("conversation", conversation);
    if (contact && /^[0-9a-f-]{36}$/i.test(contact)) params.set("contact", contact);
    if (access.data.admin) {
      const target = legacy === "team" ? "staff"
        : legacy === "security" ? "email-security"
        : legacy === "identity" ? "email-brand"
        : legacy === "operations" ? "operations-center"
        : "communications";
      params.set("section", target);
      window.location.replace("/admin?" + params.toString());
      return;
    }
    if (access.data.staff?.active) {
      const target = legacy === "inbox" ? "inbox"
        : legacy === "emails" ? "emails"
        : legacy === "mailboxes" ? "mailboxes"
        : legacy === "resources" ? "resources"
        : legacy === "operations" ? "quality"
        : legacy === "security" ? "security"
        : legacy === "identity" ? "profile"
        : "overview";
      if (target !== "overview") params.set("section", target);
      window.location.replace("/staff" + (params.size ? "?" + params.toString() : ""));
      return;
    }
    window.location.replace("/app");
  }, [access.data]);
  if (access.isError) return <main className="grid min-h-[60vh] place-items-center p-6 text-center"><div><p className="font-semibold">Espace indisponible</p><p className="mt-1 text-sm text-muted-foreground">Impossible de vérifier votre accès. Reconnectez-vous puis réessayez.</p></div></main>;
  return <main className="grid min-h-[60vh] place-items-center gap-3 text-muted-foreground"><Activity className="h-7 w-7 animate-pulse"/><p className="text-sm">Redirection vers votre espace ElooGo…</p><LoaderCircle className="h-5 w-5 animate-spin"/></main>;
}
