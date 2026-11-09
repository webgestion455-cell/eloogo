import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import {
  AppScreen,
  PageHeading,
  StatePanel,
  StatusPill,
  Surface,
  ActionButton,
  LoadingPanel,
} from '@/src/components/ui';
import { roleLabel, sectorLabel } from '@/src/lib/data';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function SpacesScreen() {
  const colors = useColors();
  const router = useRouter();
  const {
    workspaces,
    activeWorkspace,
    isLoading,
    error,
    selectWorkspace,
    refreshWorkspaces,
  } = useWorkspace();

  return (
    <AppScreen
      refreshControl={
        <RefreshControl
          refreshing={isLoading}
          onRefresh={() => void refreshWorkspaces()}
          tintColor={colors.accentForeground}
        />
      }
    >
      <PageHeading
        eyebrow="Espace de travail"
        title="Mes espaces"
        subtitle="Les entreprises et équipes rattachées à votre compte ElooGo."
      />
      {isLoading ? <LoadingPanel label="Chargement de vos espaces…" /> : null}
      {error ? (
        <StatePanel
          icon="wifi-off"
          title="Espaces indisponibles"
          message="Vérifiez votre connexion puis faites glisser l’écran vers le bas pour réessayer."
          action={
            <ActionButton
              label="Réessayer"
              icon="refresh-cw"
              onPress={() => void refreshWorkspaces()}
              variant="quiet"
            />
          }
        />
      ) : null}
      {!isLoading && !error && workspaces.length === 0 ? (
        <StatePanel
          icon="briefcase"
          title="Aucun espace pour le moment"
          message="Lorsqu’un propriétaire vous ajoutera à une entreprise ElooGo, elle apparaîtra ici."
        />
      ) : null}
      <View style={styles.list}>
        {workspaces.map((workspace) => {
          const selected = workspace.id === activeWorkspace?.id;
          return (
            <Pressable
              key={workspace.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              testID={`workspace-${workspace.id}`}
              onPress={() => {
                selectWorkspace(workspace.id);
                router.replace('/(tabs)');
              }}
              style={({ pressed }) => [
                styles.workspaceCard,
                { backgroundColor: colors.card, borderColor: selected ? colors.accent : colors.border },
                selected && { borderWidth: 1.5 },
                pressed && { opacity: 0.8, transform: [{ scale: 0.99 }] },
              ]}
            >
              <View style={[styles.sectorIcon, { backgroundColor: colors.secondary }]}>
                <Feather
                  name={sectorIcon(workspace.sector)}
                  size={21}
                  color={selected ? colors.accentForeground : colors.foreground}
                />
              </View>
              <View style={styles.workspaceCopy}>
                <View style={styles.titleLine}>
                  <Text
                    numberOfLines={1}
                    style={[styles.workspaceName, { color: colors.foreground }]}
                  >
                    {workspace.name}
                  </Text>
                  {selected ? (
                    <Feather name="check-circle" size={16} color={colors.accentForeground} />
                  ) : null}
                </View>
                <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                  {sectorLabel(workspace.sector)} · {roleLabel(workspace.role)}
                </Text>
                <View style={styles.pills}>
                  <StatusPill
                    label={workspace.status === 'active' ? 'Actif' : workspace.status}
                    positive={workspace.status === 'active'}
                  />
                  <Text style={[styles.currency, { color: colors.mutedForeground }]}>
                    {workspace.currency}
                  </Text>
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
            </Pressable>
          );
        })}
      </View>
    </AppScreen>
  );
}

function sectorIcon(sector: string): keyof typeof Feather.glyphMap {
  switch (sector.toLowerCase()) {
    case 'restaurant':
    case 'restaurants':
      return 'coffee';
    case 'school':
    case 'education':
      return 'book-open';
    case 'clinic':
    case 'health':
      return 'activity';
    case 'hotel':
    case 'hospitality':
      return 'map';
    case 'construction':
    case 'building':
      return 'tool';
    case 'commerce':
    case 'retail':
    case 'shop':
      return 'shopping-bag';
    default:
      return 'briefcase';
  }
}

const styles = StyleSheet.create({
  list: { gap: 11 },
  workspaceCard: {
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 13,
    padding: 15,
  },
  sectorIcon: {
    alignItems: 'center',
    borderRadius: 15,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  workspaceCopy: { flex: 1, gap: 5 },
  titleLine: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  workspaceName: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 15 },
  meta: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  pills: { alignItems: 'center', flexDirection: 'row', gap: 9, marginTop: 3 },
  currency: { fontFamily: 'Inter_500Medium', fontSize: 11 },
});
