import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/providers/AuthProvider";
import { supabaseConfigured } from "@/lib/supabase";
import { theme } from "@/theme";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RouteGuard() {
  const { session, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === "(auth)";
    const isResetRoute = segments[0] === "reset-password";
    if (!session && !inAuth && !isResetRoute) router.replace("/(auth)/sign-in");
    else if (session && inAuth) router.replace("/(tabs)");
    SplashScreen.hideAsync().catch(() => undefined);
  }, [session, loading, segments, router]);

  if (loading) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.background }}><ActivityIndicator size="large" color={theme.colors.primary} /></View>;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background }, animation: "fade" }} />;
}

export default function RootLayout() {
  return <SafeAreaProvider><AuthProvider><StatusBar style="dark" /><RouteGuard /></AuthProvider></SafeAreaProvider>;
}
