import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Linking } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import { completeAuthFromUrl, supabase } from '@/src/lib/supabase';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let mounted = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) {
        setSession(nextSession);
        setIsLoading(false);
      }
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (mounted) {
        if (!error) setSession(data.session);
        setIsLoading(false);
      }
    });

    const processUrl = (url: string) => {
      void completeAuthFromUrl(url).catch(() => {
        // The destination screen presents a recoverable message if a callback fails.
      });
    };
    const urlSubscription = Linking.addEventListener('url', ({ url }) =>
      processUrl(url),
    );
    void Linking.getInitialURL()
      .then((url) => {
        if (url) processUrl(url);
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      urlSubscription.remove();
    };
  }, []);

  const value = useMemo(
    () => ({ session, user: session?.user ?? null, isLoading }),
    [session, isLoading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé dans AuthProvider.');
  return context;
}
