import 'react-native-url-polyfill/auto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

// These are public client settings (never use a service_role/secret key here).
// EAS environment variables may override them for staging or other deployments.
const configuredSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const configuredPublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

// Empty EAS variables must not override the known public project configuration.
const supabaseUrl =
  configuredSupabaseUrl || 'https://oibvuplacrxpycqcfwmy.supabase.co';
const supabasePublishableKey =
  configuredPublishableKey || 'sb_publishable_YstjrcKxg-zH4u_3i3XUIQ_LJUSE4jo';

const browserStorage = {
  getItem: async (key: string) =>
    typeof window === 'undefined' ? null : window.localStorage.getItem(key),
  setItem: async (key: string, value: string) => {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  },
  removeItem: async (key: string) => {
    if (typeof window !== 'undefined') window.localStorage.removeItem(key);
  },
};

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabasePublishableKey!, {
      auth: {
        storage: Platform.OS === 'web' ? browserStorage : {
          getItem: (key: string) => SecureStore.getItemAsync(key),
          setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
          removeItem: (key: string) => SecureStore.deleteItemAsync(key),
        },
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'La connexion sécurisée ElooGo n’est pas configurée pour cette application.',
    );
  }
  return supabase;
}

export async function completeAuthFromUrl(url: string) {
  const client = requireSupabase();
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const code = params.get('code');
  const callbackError =
    params.get('error_description') ??
    params.get('error') ??
    fragment.get('error_description') ??
    fragment.get('error');

  if (callbackError) {
    throw new Error(decodeURIComponent(callbackError.replace(/\+/g, ' ')));
  }

  if (code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return;
  }

  const accessToken = fragment.get('access_token') ?? params.get('access_token');
  const refreshToken = fragment.get('refresh_token') ?? params.get('refresh_token');
  if (accessToken && refreshToken) {
    const { error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) throw error;
  }
}
