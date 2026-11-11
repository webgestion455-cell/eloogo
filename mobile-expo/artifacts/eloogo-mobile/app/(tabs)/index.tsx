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
import { LinearGradient } from 'expo-linear-gradient';
import {
  ActionButton,
  AppScreen,
  BrandHeader,
  IconButton,
  LoadingPanel,
  PageHeading,
  StatePanel,
  StatusPill,
  Surface,
} from '@/src/components/ui';
import {
  formatDate,
  getConversations,
  getNotifications,
  getRecords,
  hasPermission,
} from '@/src/lib/data';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const { user } = useAuth();
  const {
    workspaces,
    activeWorkspace,
    selectWorkspace,
    isLoading: spacesLoading,
    error: spacesError,
    refreshWorkspaces,
  } = useWorkspace();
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
  const notificationsQuery = useQuery({
    queryKey: ['notifications', activeWorkspace?.id, user?.id],
    queryFn: () => getNotifications(activeWorkspace!.id, user!.id),
    enabled: Boolean(activeWorkspace && user),
    staleTime: 15_000,
  });
  const messagesQuery = useQuery({
    queryKey: ['conversations', activeWorkspace?.id],
    queryFn: () => getConversations(activeWorkspace!.id),
    enabled: Boolean(
      activeWorkspace && workspaceReady && hasPermission(activeWorkspace, 'messages.view'),
    ),
    staleTime: 15_000,
  });

  const displayName =
    user?.user_metadata?.full_name?.toString().trim() ||
    user?.email?.split('@')[0] ||
    'vous';
  const greetingName = displayName.split(/\s+/)[0];
  const visibleRecords = (recordsQuery.data ?? []).filter(
    (record) =>
      activeWorkspace &&
      hasPermission(activeWorkspace, `rec.${record.kind}`),
  );
  const unreadCount =
    notificationsQuery.data?.filter((notification) => !notification.read_at)
      .length ?? 0;
  const refreshing =
    spacesLoading ||
    recordsQuery.isFetching ||
    notificationsQuery.isFetching ||
    messagesQuery.isFetching;

  const refresh = async () => {
    const tasks: Promise<unknown>[] = [refreshWorkspaces()];
    if (activeWorkspace && workspaceReady && user) {
      tasks.push(recordsQuery.refetch(), notificationsQuery.refetch());
      if (hasPermission(activeWorkspace, 'messages.view')) {
        tasks.push(messagesQuery.refetch());
      }
    }
    await Promise.all(tasks);
  };

  if ((tenantId || tenantSlug) && !workspaceReady) {
    return (
      <AppScreen>
        {spacesLoading ? (
          <LoadingPanel label="Ouverture de votre espace…" />
        ) : (
          <StatePanel
            icon="briefcase"
            title="Espace introuvable"
            message="Cet espace n’est pas disponible avec votre compte."
            action={<ActionButton label="Voir mes espaces" icon="grid" onPress={() => router.push('/(tabs)/spaces')} />}
          />
        )}
      </AppScreen>
    );
  }

  return (
    <AppScreen
      header={
        <BrandHeader
          rightAction={
            <View style={styles.headerActions}>
              <IconButton
                icon="bell"
                accessibilityLabel="Notifications"
                badge={unreadCount > 0}
                onPress={() => router.push('/(tabs)/notifications')}
              />
              <IconButton
                icon="user"
                accessibilityLabel="Mon profil"
                onPress={() => router.push('/profile')}
              />
            </View>
          }
        />
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={colors.accentForeground}
        />
      }
    >
      <PageHeading
        eyebrow="Votre espace professionnel"
        title={`Bonjour, ${greetingName}`}
        subtitle="Votre activité ElooGo, claire et accessible en mobilité."
      />

      {activeWorkspace ? (
        <ActionButton
          label="Accéder aux modules métier"
          icon="grid"
          variant="secondary"
          onPress={() => router.push('/modules' as any)}
        />
      ) : null}

      {spacesLoading ? <LoadingPanel label="Chargement de vos espaces…" /> : null}
      {spacesError ? (
        <StatePanel
          icon="wifi-off"
          title="Votre espace n’est pas disponible"
          message="Vérifiez votre connexion et actualisez pour réessayer."
          action={
            <ActionButton
              label="Réessayer"
              icon="refresh-cw"
              variant="quiet"
              onPress={() => void refreshWorkspaces()}
            />
          }
        />
      ) : null}

      {!spacesLoading && !spacesError && workspaces.length === 0 ? (
        <StatePanel
          icon="briefcase"
          title="Bienvenue sur ElooGo"
          message="Aucun espace n’est encore rattaché à votre compte. Une invitation d’entreprise apparaîtra ici."
          action={
            <ActionButton
              label="Voir les espaces"
              icon="grid"
              variant="quiet"
              onPress={() => router.push('/(tabs)/spaces')}
            />
          }
        />
      ) : null}

      {activeWorkspace ? (
        <>
          <Pressable
            accessibilityRole="button"
            testID="active-workspace-card"
            onPress={() => router.push('/(tabs)/spaces')}
          >
            <LinearGradient
              colors={[colors.foreground, colors.primary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.workspaceHero}
            >
              <View style={styles.heroTop}>
                <View style={[styles.heroSymbol, { backgroundColor: colors.accent }]}>
                  <Feather name="briefcase" size={18} color={colors.accentForeground} />
                </View>
                <View style={styles.heroChange}>
                  <Text style={[styles.heroChangeText, { color: colors.heroForeground }]}>
                    Changer d’espace
                  </Text>
                  <Feather name="arrow-up-right" size={14} color={colors.heroForeground} />
                </View>
              </View>
              <Text style={[styles.heroEyebrow, { color: colors.heroMuted }]}>
                ESPACE ACTIF
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.heroTitle, { color: colors.heroForeground }]}
              >
                {activeWorkspace.name}
              </Text>
              <View style={styles.heroMeta}>
                <Text style={[styles.heroMetaText, { color: colors.heroMuted }]}>
                  {activeWorkspace.sector}
                </Text>
                <View style={[styles.heroDot, { backgroundColor: colors.heroSubtle }]} />
                <Text style={[styles.heroMetaText, { color: colors.heroMuted }]}>
                  {activeWorkspace.role}
                </Text>
                <StatusPill
                  label={activeWorkspace.status === 'active' ? 'Actif' : activeWorkspace.status}
                  positive={activeWorkspace.status === 'active'}
                />
              </View>
            </LinearGradient>
          </Pressable>

          <View style={styles.statsRow}>
            <Surface style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: colors.secondary }]}>
                <Feather name="file-text" size={17} color={colors.foreground} />
              </View>
              <Text style={[styles.statValue, { color: colors.foreground }]}>
                {recordsQuery.isLoading ? '—' : visibleRecords.length}
              </Text>
              <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
                Dossiers accessibles
              </Text>
            </Surface>
            <Surface style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: colors.accent }]}>
                <Feather name="bell" size={17} color={colors.accentForeground} />
              </View>
              <Text style={[styles.statValue, { color: colors.foreground }]}>
                {notificationsQuery.isLoading ? '—' : unreadCount}
              </Text>
              <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
                Alertes non lues
              </Text>
            </Surface>
          </View>

          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              Accès rapides
            </Text>
            <Text style={[styles.sectionNote, { color: colors.mutedForeground }]}>
              {workspaces.length} espace{workspaces.length > 1 ? 's' : ''}
            </Text>
          </View>
          <View style={styles.actions}>
            <ActionButton
              label="Dossiers"
              icon="file-text"
              variant="secondary"
              onPress={() => router.push('/(tabs)/records')}
            />
            {hasPermission(activeWorkspace, 'messages.view') ? (
              <ActionButton
                label={`Messages${messagesQuery.data?.length ? ` · ${messagesQuery.data.length}` : ''}`}
                icon="message-circle"
                variant="secondary"
                onPress={() => router.push('/(tabs)/messages')}
              />
            ) : null}
            <ActionButton
              label="Notifications"
              icon="bell"
              variant="secondary"
              onPress={() => router.push('/(tabs)/notifications')}
            />
          </View>

          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              Activité récente
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(tabs)/records')}
            >
              <Text style={[styles.seeAll, { color: colors.accentForeground }]}>
                Tout voir
              </Text>
            </Pressable>
          </View>
          {recordsQuery.isLoading ? (
            <LoadingPanel label="Chargement de l’activité…" />
          ) : recordsQuery.error ? (
            <StatePanel
              icon="wifi-off"
              title="Activité indisponible"
              message="Les dossiers n’ont pas pu être chargés. Réessayez plus tard."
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
            <Surface style={styles.noActivity}>
              <Feather name="inbox" size={20} color={colors.mutedForeground} />
              <Text style={[styles.noActivityText, { color: colors.mutedForeground }]}>
                Aucun dossier accessible pour le moment.
              </Text>
            </Surface>
          ) : (
            <View style={styles.recentList}>
              {visibleRecords.slice(0, 3).map((record) => (
                <Pressable
                  key={record.id}
                  accessibilityRole="button"
                  testID={`recent-${record.id}`}
                  onPress={() =>
                    router.push({
                      pathname: '/record/[id]',
                      params: { id: record.id },
                    })
                  }
                >
                  <Surface style={styles.recentItem}>
                    <View style={[styles.recentIcon, { backgroundColor: colors.secondary }]}>
                      <Feather name="file-text" size={16} color={colors.foreground} />
                    </View>
                    <View style={styles.recentCopy}>
                      <Text
                        numberOfLines={1}
                        style={[styles.recentTitle, { color: colors.foreground }]}
                      >
                        {record.title}
                      </Text>
                      <Text style={[styles.recentMeta, { color: colors.mutedForeground }]}>
                        {record.kind.replace(/[_-]/g, ' ')} · {formatDate(record.created_at)}
                      </Text>
                    </View>
                    <Feather name="chevron-right" size={17} color={colors.mutedForeground} />
                  </Surface>
                </Pressable>
              ))}
            </View>
          )}
        </>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', gap: 2 },
  workspaceHero: { borderRadius: 23, gap: 14, padding: 20 },
  heroTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  heroSymbol: { alignItems: 'center', borderRadius: 12, height: 38, justifyContent: 'center', width: 38 },
  heroChange: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  heroChangeText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  heroEyebrow: { fontFamily: 'Inter_700Bold', fontSize: 9, letterSpacing: 1.3, marginTop: 7 },
  heroTitle: { fontFamily: 'Inter_700Bold', fontSize: 23, letterSpacing: -0.5 },
  heroMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroMetaText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  heroDot: { borderRadius: 3, height: 5, width: 5 },
  statsRow: { flexDirection: 'row', gap: 11 },
  statCard: { flex: 1, gap: 8, padding: 14 },
  statIcon: { alignItems: 'center', borderRadius: 11, height: 34, justifyContent: 'center', width: 34 },
  statValue: { fontFamily: 'Inter_700Bold', fontSize: 23, letterSpacing: -0.5 },
  statLabel: { fontFamily: 'Inter_500Medium', fontSize: 10, lineHeight: 14 },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, letterSpacing: -0.3 },
  sectionNote: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  seeAll: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  actions: { gap: 9 },
  noActivity: { alignItems: 'center', flexDirection: 'row', gap: 11, padding: 15 },
  noActivityText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
  recentList: { gap: 9 },
  recentItem: { alignItems: 'center', flexDirection: 'row', gap: 11, padding: 13 },
  recentIcon: { alignItems: 'center', borderRadius: 11, height: 36, justifyContent: 'center', width: 36 },
  recentCopy: { flex: 1, gap: 4 },
  recentTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  recentMeta: { fontFamily: 'Inter_400Regular', fontSize: 10 },
});
