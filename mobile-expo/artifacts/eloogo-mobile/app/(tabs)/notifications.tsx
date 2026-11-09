import React, { useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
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
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const [actionError, setActionError] = useState('');
  const query = useQuery({
    queryKey: ['notifications', activeWorkspace?.id, user?.id],
    queryFn: () => getNotifications(activeWorkspace!.id, user!.id),
    enabled: Boolean(activeWorkspace && user),
    staleTime: 15_000,
  });


  useEffect(() => {
    if (!activeWorkspace || !user) return;
    return subscribeToNotifications(activeWorkspace.id, user.id, () => {
      void queryClient.invalidateQueries({
        queryKey: ['notifications', activeWorkspace.id, user.id],
      });
    });
  }, [activeWorkspace?.id, user?.id, queryClient]);

  const markRead = async (id: string) => {
    if (!activeWorkspace || !user) return;
    setActionError('');
    try {
      await markNotificationRead(id, activeWorkspace.id, user.id);
      await queryClient.invalidateQueries({
        queryKey: ['notifications', activeWorkspace.id, user.id],
      });
    } catch {
      setActionError(
        'Cette notification n’a pas pu être marquée comme lue. Réessayez.',
      );
    }
  };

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
                accessibilityRole={unread ? 'button' : undefined}
                accessibilityLabel={
                  unread ? `Marquer comme lu : ${notification.title}` : notification.title
                }
                testID={`notification-${notification.id}`}
                onPress={() => {
                  if (unread) void markRead(notification.id);
                }}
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
