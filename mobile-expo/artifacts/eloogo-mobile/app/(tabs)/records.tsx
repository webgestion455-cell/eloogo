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
import { useQuery } from '@tanstack/react-query';
import {
  ActionButton,
  AppScreen,
  LoadingPanel,
  PageHeading,
  StatePanel,
  Surface,
  StatusPill,
} from '@/src/components/ui';
import { formatDate, getRecords, hasPermission, statusLabel } from '@/src/lib/data';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function RecordsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { user } = useAuth();
  const { activeWorkspace, workspaces, selectWorkspace } = useWorkspace();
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
  const recordsQuery = useQuery({
    queryKey: ['records', activeWorkspace?.id],
    queryFn: () => getRecords(activeWorkspace!.id),
    enabled: Boolean(activeWorkspace && workspaceReady && user),
    staleTime: 20_000,
  });
  const visibleRecords =
    recordsQuery.data?.filter(
      (record) =>
        activeWorkspace &&
        hasPermission(activeWorkspace, `rec.${record.kind}`),
    ) ?? [];

  return (
    <AppScreen
      refreshControl={
        <RefreshControl
          refreshing={recordsQuery.isFetching}
          onRefresh={() => void recordsQuery.refetch()}
          tintColor={colors.accentForeground}
        />
      }
    >
      <PageHeading
        eyebrow={activeWorkspace?.name ?? 'ElooGo'}
        title="Activité"
        subtitle="Les dossiers et opérations accessibles dans cet espace."
      />
      {!activeWorkspace ? (
        <StatePanel
          icon="briefcase"
          title="Choisissez un espace"
          message="Sélectionnez une entreprise pour voir ses dossiers."
          action={
            <ActionButton
              label="Voir mes espaces"
              icon="grid"
              onPress={() => router.push('/(tabs)/spaces')}
            />
          }
        />
      ) : !workspaceReady || recordsQuery.isLoading ? (
        <LoadingPanel label="Chargement de l’activité…" />
      ) : recordsQuery.error ? (
        <StatePanel
          icon="wifi-off"
          title="Activité indisponible"
          message="Les données n’ont pas pu être chargées. Réessayez dans un instant."
          action={
            <ActionButton
              label="Réessayer"
              icon="refresh-cw"
              variant="quiet"
              onPress={() => void recordsQuery.refetch()}
            />
          }
        />
      ) : visibleRecords.length === 0 ? (
        <StatePanel
          icon="inbox"
          title="Aucun dossier accessible"
          message="Les dossiers apparaîtront ici selon les modules activés et les autorisations de votre rôle."
        />
      ) : (
        <View style={styles.list}>
          {visibleRecords.map((record) => (
            <Pressable
              key={record.id}
              accessibilityRole="button"
              testID={`record-${record.id}`}
              onPress={() =>
                router.push({
                  pathname: '/record/[id]',
                  params: { id: record.id },
                })
              }
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Surface style={styles.recordCard}>
                <View style={[styles.recordIcon, { backgroundColor: colors.secondary }]}>
                  <Feather name="file-text" size={19} color={colors.foreground} />
                </View>
                <View style={styles.recordCopy}>
                  <Text
                    numberOfLines={1}
                    style={[styles.recordTitle, { color: colors.foreground }]}
                  >
                    {record.title}
                  </Text>
                  <Text style={[styles.recordMeta, { color: colors.mutedForeground }]}>
                    {record.kind.replace(/[_-]/g, ' ')} ·{' '}
                    {formatDate(record.starts_at ?? record.created_at)}
                  </Text>
                  <StatusPill label={statusLabel(record.status)} positive={record.status === 'active'} />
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
  recordCard: { alignItems: 'center', flexDirection: 'row', gap: 12, padding: 14 },
  recordIcon: { alignItems: 'center', borderRadius: 13, height: 42, justifyContent: 'center', width: 42 },
  recordCopy: { flex: 1, gap: 6 },
  recordTitle: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  recordMeta: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
});
