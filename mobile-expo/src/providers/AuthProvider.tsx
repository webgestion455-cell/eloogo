import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Linking } from "react-native";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type AuthContextValue = { session: Session | null; user: User | null; loading: boolean; signOut: () => Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);

async function consumeAuthUrl(url: string) {
  try {
    const query = url.split("?")[1]?.split("#")[0] ?? "";
    const queryParams = new URLSearchParams(query);
    const code = queryParams.get("code");
    if (code) {
      await supabase.auth.exchangeCodeForSession(code);
      return;
    }
    const hash = url.split("#")[1] ?? "";
    const params = new URLSearchParams(hash);
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    if (accessToken && refreshToken) {
      await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    }
  } catch { /* Invalid or unrelated deep links must not crash app startup. */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) { setSession(data.session); setLoading(false); }
    }).catch(() => { if (alive) setLoading(false); });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession); setLoading(false);
    });
    const urlSubscription = Linking.addEventListener("url", ({ url }) => { void consumeAuthUrl(url); });
    Linking.getInitialURL().then(url => { if (url) void consumeAuthUrl(url); }).catch(() => undefined);
    return () => { alive = false; subscription.unsubscribe(); urlSubscription.remove(); };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session, user: session?.user ?? null, loading,
    signOut: async () => { const { error } = await supabase.auth.signOut(); if (error) throw error; }
  }), [session, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return context;
}
