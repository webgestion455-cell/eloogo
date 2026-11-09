import React, { useEffect } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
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
import { formatDate, getConversations, hasPermission, subscribeToConversations } from '@/src/lib/data';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function MessagesScreen() {
  const colors = useColors();
  const router = useRouter();
  const { activeWorkspace, workspaces, selectWorkspace, isLoading: workspacesLoading } = useWorkspace();
  const { tenantId, tenantSlug } = useLocalSearchParams<{ tenantId?: string; tenantSlug?: string }>();
  const targetWorkspace = tenantId
    ? workspaces.find((workspace) => workspace.id === tenantId)
    : tenantSlug
      ? workspaces.find((workspace) => workspace.slug === tenantSlug)
      : undefined;
  const workspaceTargetId = tenantId || targetWorkspace?.id;
  const workspaceReady = (!tenantId && !tenantSlug) || activeWorkspace?.id === workspaceTargetId;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (
      workspaceTargetId &&
      activeWorkspace &&
      activeWorkspace.id !== workspaceTargetId &&
      workspaces.some((workspace) => workspace.id === workspaceTargetId)
    ) {
      selectWorkspace(workspaceTargetId);
    }
  }, [workspaceTargetId, activeWorkspace?.id, workspaces, selectWorkspace]);
  const allowed = activeWorkspace && workspaceReady
    ? hasPermission(activeWorkspace, 'messages.view')
    : false;
  const query = useQuery({
    queryKey: ['conversations', activeWorkspace?.id],
    queryFn: () => getConversations(activeWorkspace!.id),
    enabled: Boolean(activeWorkspace && workspaceReady && allowed),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!activeWorkspace || !allowed) return;
    return subscribeToConversations(activeWorkspace.id, () => {
      void queryClient.invalidateQueries({
        queryKey: ['conversations', activeWorkspace.id],
      });
    });
  }, [activeWorkspace?.id, allowed, queryClient]);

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
        title="Messages"
        subtitle="Vos conversations professionnelles, réunies au même endroit."
      />
      {!activeWorkspace ? (
        <StatePanel
          icon="briefcase"
          title="Choisissez un espace"
          message="Sélectionnez une entreprise pour consulter ses conversations."
          action={
            <ActionButton
              label="Voir mes espaces"
              icon="grid"
              onPress={() => router.push('/(tabs)/spaces')}
            />
          }
        />
      ) : !allowed ? (
        <StatePanel
          icon="lock"
          title="Messagerie non activée"
          message="Votre rôle ou les modules de cet espace ne donnent pas accès aux messages."
        />
      ) : query.isLoading ? (
        <LoadingPanel label="Chargement des conversations…" />
      ) : query.error ? (
        <StatePanel
          icon="wifi-off"
          title="Messages indisponibles"
          message="Impossible de charger la messagerie. Réessayez."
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
          icon="message-circle"
          title="Aucune conversation"
          message="Les conversations de cet espace apparaîtront ici."
        />
      ) : (
        <View style={styles.list}>
          {query.data?.map((conversation) => (
            <Pressable
              key={conversation.id}
              accessibilityRole="button"
              testID={`conversation-${conversation.id}`}
              onPress={() =>
                router.push({
                  pathname: '/conversation/[id]',
                  params: { id: conversation.id },
                })
              }
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Surface style={styles.conversationCard}>
                <View style={[styles.conversationIcon, { backgroundColor: colors.accent }]}>
                  <Feather name="message-square" size={19} color={colors.accentForeground} />
                </View>
                <View style={styles.copy}>
                  <View style={styles.titleRow}>
                    <Text
                      numberOfLines={1}
                      style={[styles.title, { color: colors.foreground }]}
                    >
                      {conversation.title || 'Conversation ElooGo'}
                    </Text>
                    <Text style={[styles.date, { color: colors.mutedForeground }]}>
                      {formatDate(conversation.last_message_at ?? conversation.created_at)}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={2}
                    style={[styles.preview, { color: colors.mutedForeground }]}
                  >
                    {'Ouvrir la conversation'}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
              </Surface>
            </Pressable>
          ))}
        </View>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  conversationCard: { alignItems: 'center', flexDirection: 'row', gap: 12, padding: 14 },
  conversationIcon: { alignItems: 'center', borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
  copy: { flex: 1, gap: 6 },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  title: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 14 },
  date: { fontFamily: 'Inter_400Regular', fontSize: 9 },
  preview: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
});
