import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AuthProvider } from '@/src/providers/auth-provider';
import { WorkspaceProvider, useWorkspace } from '@/src/providers/workspace-provider';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';

// Prevent the splash screen from auto-hiding before asset loading is complete.
if (Platform.OS !== 'web') {
  void SplashScreen.preventAutoHideAsync();
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 20_000,
      refetchOnWindowFocus: false,
    },
  },
});

function RootLayoutNav() {
  const router = useRouter();
  const { workspaces } = useWorkspace();
  const handledResponse = useRef<string | null>(null);

  useEffect(() => {
    const openFromData = (data: Record<string, unknown>) => {
      const actionUrl =
        typeof data.action_url === 'string'
          ? data.action_url
          : typeof data.url === 'string'
            ? data.url
            : '';
      let conversationId =
        typeof data.conversation_id === 'string' ? data.conversation_id : '';
      let targetWorkspaceId: string | undefined;
      let targetTenantSlug: string | undefined;
      if (actionUrl.startsWith('/') && !actionUrl.startsWith('//')) {
        try {
          const url = new URL(actionUrl, 'https://eloogo.app');
          if (url.origin === 'https://eloogo.app') {
            conversationId =
              conversationId ||
              url.searchParams.get('conversation') ||
              url.searchParams.get('supportConversation') ||
              '';
            const tenantSlug = url.pathname.match(/^\/app\/([^/]+)/)?.[1];
            const targetWorkspace = tenantSlug
              ? workspaces.find((workspace) => workspace.slug === tenantSlug)
              : undefined;
            targetWorkspaceId = targetWorkspace?.id;
            targetTenantSlug = tenantSlug;
            if (/\/(messages|chat-clients|customer-email)$/.test(url.pathname)) {
              if (!conversationId) {
                router.push({
                  pathname: '/(tabs)/messages',
                  params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : tenantSlug ? { tenantSlug } : {},
                });
                return;
              }
            } else if (/\/notifications$/.test(url.pathname)) {
              router.push({
                pathname: '/(tabs)/notifications',
                params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : tenantSlug ? { tenantSlug } : {},
              });
              return;
            } else if (/\/records(?:\/|$)/.test(url.pathname)) {
              router.push({
                pathname: '/(tabs)/records',
                params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : tenantSlug ? { tenantSlug } : {},
              });
              return;
            } else if (/^\/app\/[^/]+$/.test(url.pathname)) {
              router.push({
                pathname: '/(tabs)',
                params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : tenantSlug ? { tenantSlug } : {},
              });
              return;
            }
          }
        } catch {
          // Fall through to the notifications inbox.
        }
      }
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)) {
        router.push({
          pathname: '/conversation/[id]',
          params: {
            id: conversationId,
            ...(targetWorkspaceId ? { tenantId: targetWorkspaceId } : {}),
            ...(targetTenantSlug ? { tenantSlug: targetTenantSlug } : {}),
          },
        });
      } else {
        router.push('/(tabs)/notifications');
      }
    };

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const requestId = response.notification.request.identifier;
      if (handledResponse.current === requestId) return;
      handledResponse.current = requestId;
      openFromData(
        response.notification.request.content.data as Record<string, unknown>,
      );
    });

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const requestId = response.notification.request.identifier;
      if (handledResponse.current === requestId) return;
      handledResponse.current = requestId;
      openFromData(
        response.notification.request.content.data as Record<string, unknown>,
      );
    });

    return () => subscription.remove();
  }, [router, workspaces]);

  return (
    <Stack screenOptions={{ headerShown: false, headerBackTitle: 'Retour' }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="auth" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="profile/edit" />
      <Stack.Screen name="record/[id]" />
      <Stack.Screen name="conversation/[id]" />
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="login-callback" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (Platform.OS !== 'web' && !fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <WorkspaceProvider>
              <GestureHandlerRootView style={{ flex: 1 }}>
                <KeyboardProvider>
                  <RootLayoutNav />
                </KeyboardProvider>
              </GestureHandlerRootView>
            </WorkspaceProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
