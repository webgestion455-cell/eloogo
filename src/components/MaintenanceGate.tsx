import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { db } from "@/lib/db";
import { Maintenance } from "@/components/motion/Anim";

/** Platform-wide maintenance switch controlled by the Super Admin. Admin & auth pages stay reachable. */
export function MaintenanceGate({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [state, setState] = useState<{ on: boolean; msg: string | null; admin: boolean }>({ on: false, msg: null, admin: false });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange(() => setTick((t) => t + 1));
    const iv = setInterval(() => setTick((t) => t + 1), 30000);
    return () => { data.subscription.unsubscribe(); clearInterval(iv); };
  }, []);
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await db.from("platform_settings").select("maintenance, maintenance_message").eq("id", 1).maybeSingle();
      if (!data?.maintenance) return alive && setState({ on: false, msg: null, admin: false });
      const { data: s } = await db.auth.getSession();
      const uid = s.session?.user.id;
      const admin = uid ? Boolean((await db.rpc("has_role", { _user_id: uid, _role: "admin" })).data) : false;
      // Maintenance: sign out every non-admin account automatically.
      if (uid && !admin) await db.auth.signOut();
      if (alive) setState({ on: true, msg: data.maintenance_message, admin });
    })();
    return () => { alive = false; };
  }, [path, tick]);
  const exempt = ["/admin", "/auth", "/api", "/reset-password", "/compte"].some((p) => path.startsWith(p));
  if (!state.on || state.admin || exempt) return <>{children}</>;
  return (
    <div className="grid min-h-screen place-items-center bg-background p-6 text-center text-foreground">
      <div className="max-w-md">
        <Maintenance className="mx-auto h-32 w-32" />
        <h1 className="mt-6 text-3xl font-semibold">Maintenance en cours</h1>
        <p className="mt-3 text-muted-foreground">{state.msg || "Nous améliorons la plateforme. Le service revient dans quelques instants."}</p>
        <Link to="/auth" search={{ next: "/admin" }} className="mt-8 inline-block text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Accès administrateur
        </Link>
      </div>
    </div>
  );
}
