import React, { useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { enableNativePush, disableNativePush, getNativePushStatus } from '@/src/lib/push';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActionButton,
  AppScreen,
  LoadingPanel,
  PageHeading,
  StatePanel,
  Surface,
} from '@/src/components/ui';
import { getNotifications, markNotificationRead, subscribeToNotifications } from '@/src/lib/data';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function NotificationsScreen() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { user } = useAuth();
  const { activeWorkspace, workspaces, selectWorkspace, isLoading: workspacesLoading } = useWorkspace();
  const { tenantId, tenantSlug } = useLocalSearchParams<{ tenantId?: string; tenantSlug?: string }>();
  const targetWorkspace = tenantId
    ? workspaces.find((workspace) => workspace.id === tenantId)
    : tenantSlug
      ? workspaces.find((workspace) => workspace.slug === tenantSlug)
      : undefined;
  const workspaceTargetId = tenantId || targetWorkspace?.id;
  const workspaceReady = (!tenantId && !tenantSlug) || activeWorkspace?.id === workspaceTargetId;
  useEffect(() => {
    if (workspaceTargetId && activeWorkspace && activeWorkspace.id !== workspaceTargetId) {
      selectWorkspace(workspaceTargetId);
    }
  }, [workspaceTargetId, activeWorkspace?.id, selectWorkspace]);
  const [actionError, setActionError] = useState('');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const query = useQuery({
    queryKey: ['notifications', activeWorkspace?.id, user?.id],
    queryFn: () => getNotifications(activeWorkspace!.id, user!.id),
    enabled: Boolean(activeWorkspace && workspaceReady && user),
    staleTime: 15_000,
  });


  useEffect(() => {
    if (!activeWorkspace || !user || !workspaceReady) return;
    return subscribeToNotifications(activeWorkspace.id, user.id, () => {
      void queryClient.invalidateQueries({
        queryKey: ['notifications', activeWorkspace.id, user.id],
      });
    });
  }, [activeWorkspace?.id, user?.id, queryClient, workspaceReady]);

  useEffect(() => {
    let active = true;
    if (!activeWorkspace || !user || !workspaceReady) {
      setPushEnabled(false);
      return () => { active = false; };
    }
    void getNativePushStatus(activeWorkspace.id, user.id)
      .then((enabled) => {
        if (active) setPushEnabled(enabled);
      })
      .catch(() => {
        if (active) setPushEnabled(false);
      });
    return () => { active = false; };
  }, [activeWorkspace?.id, user?.id, workspaceReady]);

  const togglePush = async () => {
    if (!activeWorkspace || !user || !workspaceReady || pushBusy) return;
    setPushBusy(true);
    setActionError('');
    try {
      if (pushEnabled) {
        await disableNativePush(activeWorkspace.id, user.id);
        setPushEnabled(false);
      } else {
        const result = await enableNativePush(activeWorkspace.id, user.id);
        if (result.enabled) {
          setPushEnabled(true);
        } else if (result.reason === 'permission_denied') {
          setActionError(
            'Les notifications sont refusées sur cet appareil. Autorisez-les dans les paramètres Android de l’application ElooGo.',
          );
        } else {
          setActionError('Les notifications natives ne sont pas disponibles sur cette plateforme.');
        }
      }
    } catch {
      setActionError(
        'Impossible d’activer les notifications sur cet appareil. Vérifiez votre connexion puis réessayez.',
      );
    } finally {
      setPushBusy(false);
    }
  };

  const openNotification = async (notification: NonNullable<typeof query.data>[number]) => {
    if (!activeWorkspace || !user || !workspaceReady) return;
    setActionError('');
    try {
      if (!notification.read_at) {
        await markNotificationRead(notification.id, activeWorkspace.id, user.id);
        await queryClient.invalidateQueries({
          queryKey: ['notifications', activeWorkspace.id, user.id],
        });
      }
    } catch {
      setActionError(
        'Cette notification n’a pas pu être marquée comme lue. Réessayez.',
      );
      return;
    }

    const target = notification.action_url;
    if (!target || !target.startsWith('/') || target.startsWith('//')) return;

    try {
      const url = new URL(target, 'https://eloogo.app');
      const pathAllowed =
        /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
        /^\/track\/[a-f0-9]{32}$/.test(url.pathname) ||
        /^\/s\/[a-z0-9-]+$/.test(url.pathname) ||
        /^\/admin(?:\/[a-z0-9_-]+)*$/.test(url.pathname) ||
        /^\/support(?:\/[a-z0-9_-]+)*$/.test(url.pathname);
      const params = [...url.searchParams];
      const validConversation = (value: string) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
      const validParams =
        params.length === 0 ||
        (params.length === 1 &&
          ((params[0][0] === 'conversation' &&
            validConversation(params[0][1]) &&
            (/\/messages$|\/chat-clients$|\/customer-email$/.test(url.pathname) ||
              url.pathname.startsWith('/support/'))) ||
            (params[0][0] === 'supportConversation' &&
              validConversation(params[0][1]) &&
              /^\/app\/[a-z0-9-]+(?:\/[a-z0-9_-]+)*$/.test(url.pathname))));
      if (url.origin !== 'https://eloogo.app' || url.hash || !pathAllowed || !validParams) {
        return;
      }

      const conversationId =
        url.searchParams.get('conversation') ||
        url.searchParams.get('supportConversation');
      const tenantSlug = url.pathname.match(/^\/app\/([^/]+)/)?.[1];
      const targetWorkspace = tenantSlug
        ? workspaces.find((workspace) => workspace.slug === tenantSlug)
        : undefined;
      if (targetWorkspace && targetWorkspace.id !== activeWorkspace.id) {
        selectWorkspace(targetWorkspace.id);
      }
      if (conversationId) {
        router.push({
          pathname: '/conversation/[id]',
          params: {
            id: conversationId,
            ...(targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : {}),
          },
        });
      } else if (/\/(messages|chat-clients|customer-email)$/.test(url.pathname)) {
        router.push({
          pathname: '/(tabs)/messages',
          params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : {},
        });
      } else if (/\/notifications$/.test(url.pathname)) {
        router.push({
          pathname: '/(tabs)/notifications',
          params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : {},
        });
      } else if (/^\/app\/[^/]+$/.test(url.pathname)) {
        router.push({
          pathname: '/(tabs)',
          params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : {},
        });
      } else if (/\/records(?:\/|$)/.test(url.pathname)) {
        router.push({
          pathname: '/(tabs)/records',
          params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : {},
        });
      } else {
        // The mobile home is the safe landing point for authenticated SaaS routes
        // that do not yet have a dedicated native screen.
        router.push({
          pathname: '/(tabs)',
          params: targetWorkspace ? { tenantId: targetWorkspace.id, tenantSlug: targetWorkspace.slug } : {},
        });
      }
    } catch {
      // Ignore malformed destinations; never open an untrusted external URL.
    }
  };

  if ((tenantId || tenantSlug) && !workspaceReady) {
    return (
      <AppScreen>
        {workspacesLoading ? (
          <LoadingPanel label="Ouverture de votre espace…" />
        ) : (
          <StatePanel icon="briefcase" title="Espace introuvable" message="Cet espace n’est pas disponible avec votre compte." action={<ActionButton label="Voir mes espaces" icon="grid" onPress={() => router.push('/(tabs)/spaces')} />} />
        )}
      </AppScreen>
    );
  }

  return (
    <AppScreen
      refreshControl={
        <RefreshControl
          refreshing={query.isFetching}
          onRefresh={() => void query.refetch()}
          tintColor={colors.accentForeground}
        />
      }
    >
      <PageHeading
        eyebrow={activeWorkspace?.name ?? 'ElooGo'}
        title="Notifications"
        subtitle="Les dernières informations liées à votre espace."
      />
      {activeWorkspace && user ? (
        <Surface style={styles.pushCard}>
          <View style={styles.pushRow}>
            <View style={[styles.iconWrap, { backgroundColor: colors.accent }]}>
              <Feather name="smartphone" size={18} color={colors.accentForeground} />
            </View>
            <View style={styles.copy}>
              <Text style={[styles.title, { color: colors.foreground }]}>
                Notifications sur cet appareil
              </Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>
                {pushEnabled
                  ? 'Les alertes ElooGo peuvent apparaître même lorsque l’application est en arrière-plan.'
                  : 'Activez les alertes pour recevoir les informations importantes sur ce téléphone.'}
              </Text>
            </View>
          </View>
          <ActionButton
            label={pushBusy ? 'Patientez…' : pushEnabled ? 'Désactiver les notifications' : 'Activer les notifications'}
            icon={pushBusy ? 'loader' : pushEnabled ? 'bell-off' : 'bell'}
            variant="quiet"
            disabled={pushBusy}
            onPress={() => void togglePush()}
          />
        </Surface>
      ) : null}
      {actionError ? (
        <Text style={[styles.actionError, { color: colors.destructive }]}>
          {actionError}
        </Text>
      ) : null}
      {!activeWorkspace ? (
        <StatePanel
          icon="briefcase"
          title="Aucun espace sélectionné"
          message="Choisissez un espace pour afficher ses notifications."
        />
      ) : query.isLoading ? (
        <LoadingPanel label="Chargement des notifications…" />
      ) : query.error ? (
        <StatePanel
          icon="wifi-off"
          title="Notifications indisponibles"
          message="Vérifiez votre réseau puis réessayez."
          action={
            <ActionButton
              label="Réessayer"
              icon="refresh-cw"
              variant="quiet"
              onPress={() => void query.refetch()}
            />
          }
        />
      ) : (query.data?.length ?? 0) === 0 ? (
        <StatePanel
          icon="bell"
          title="Tout est à jour"
          message="Les nouvelles notifications apparaîtront ici."
        />
      ) : (
        <View style={styles.list}>
          {query.data?.map((notification) => {
            const unread = !notification.read_at;
            return (
              <Pressable
                key={notification.id}
                accessibilityRole="button"
                accessibilityLabel={
                  `Ouvrir la notification : ${notification.title}`
                }
                testID={`notification-${notification.id}`}
                onPress={() => void openNotification(notification)}
              >
                <Surface
                  style={[
                    styles.notificationCard,
                    unread && { borderColor: colors.accent },
                  ]}
                >
                  <View style={[styles.iconWrap, { backgroundColor: unread ? colors.accent : colors.secondary }]}>
                    <Feather
                      name={unread ? 'bell' : 'check'}
                      size={18}
                      color={unread ? colors.accentForeground : colors.mutedForeground}
                    />
                  </View>
                  <View style={styles.copy}>
                    <View style={styles.titleLine}>
                      <Text style={[styles.title, { color: colors.foreground }]}>
                        {notification.title}
                      </Text>
                      {unread ? <View style={[styles.unreadDot, { backgroundColor: colors.accent }]} /> : null}
                    </View>
                    {notification.body ? (
                      <Text style={[styles.body, { color: colors.mutedForeground }]}>
                        {notification.body}
                      </Text>
                    ) : null}
                    <Text style={[styles.date, { color: colors.mutedForeground }]}>
                      {notification.created_at
                        ? new Intl.DateTimeFormat('fr-FR', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(notification.created_at))
                        : 'Date non précisée'}
                    </Text>
                  </View>
                </Surface>
              </Pressable>
            );
          })}
        </View>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  pushCard: { gap: 12, padding: 15 },
  pushRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  list: { gap: 10 },
  notificationCard: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, padding: 15 },
  iconWrap: { alignItems: 'center', borderRadius: 13, height: 42, justifyContent: 'center', width: 42 },
  copy: { flex: 1, gap: 6 },
  titleLine: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  title: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 14, lineHeight: 19 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
  date: { fontFamily: 'Inter_400Regular', fontSize: 10, marginTop: 2 },
  unreadDot: { borderRadius: 4, height: 8, width: 8 },
  actionError: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 18 },
});
