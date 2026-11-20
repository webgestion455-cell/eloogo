import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth", search: { next: location.href } });

    // Accounts with a pending closure can only access the recovery screen.
    if (location.pathname !== "/account-deletion") {
      const { data: deletion, error: deletionError } = await db.rpc("my_account_deletion_status");
      if (!deletionError && Array.isArray(deletion) && deletion.some((item) => item.requested === true)) {
        throw redirect({ to: "/account-deletion", replace: true });
      }
    }

    // Every active ElooGo platform employee must land in their platform workspace,
    // never in the tenant-space selector. The profile is returned by a server-validated RPC.
    if (location.pathname.replace(/\/+$/, "") === "/app" && new URLSearchParams(location.searchStr ?? "").get("view") !== "spaces") {
      const { data: staffProfile, error: staffProfileError } = await db.rpc("my_platform_staff_profile");
      if (!staffProfileError && staffProfile && typeof staffProfile === "object" && (staffProfile as { active?: boolean }).active === true) {
        const profile = staffProfile as { department?: string };
        if (profile.department === "support") throw redirect({ to: "/support", replace: true });
        if (profile.department === "recruitment") throw redirect({ to: "/admin-opportunites", replace: true });
        throw redirect({ to: "/staff", replace: true });
      }
    }
    return { user: data.user };
  },
  component: () => <Outlet />,
});
