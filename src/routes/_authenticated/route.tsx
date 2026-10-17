import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });

    // Accounts with a pending closure can only access the recovery screen.
    if (location.pathname !== "/account-deletion") {
      const { data: deletion, error: deletionError } = await db.rpc("my_account_deletion_status");
      if (!deletionError && Array.isArray(deletion) && deletion.some((item) => item.requested === true)) {
        throw redirect({ to: "/account-deletion", replace: true });
      }
    }
    return { user: data.user };
  },
  component: () => <Outlet />,
});
