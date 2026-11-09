import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import {
  AppScreen,
  LoadingPanel,
  StatePanel,
  StatusPill,
  Surface,
} from '@/src/components/ui';
import { formatDate, getRecord, hasPermission, statusLabel } from '@/src/lib/data';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function RecordDetailScreen() {
  const colors = useColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { activeWorkspace } = useWorkspace();
  const query = useQuery({
    queryKey: ['record', activeWorkspace?.id, id],
    queryFn: () => getRecord(activeWorkspace!.id, String(id)),
    enabled: Boolean(activeWorkspace && id),
    staleTime: 20_000,
  });
  const record = query.data;

  if (!activeWorkspace) return <Redirect href="/(tabs)/spaces" />;

  return (
    <AppScreen tabbed={false}>
      <View style={styles.topLine}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retour"
          onPress={() => router.back()}
          style={styles.back}
        >
          <Feather name="arrow-left" size={21} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.topTitle, { color: colors.foreground }]}>
          Détail du dossier
        </Text>
      </View>
      {query.isLoading ? (
        <LoadingPanel label="Chargement du dossier…" />
      ) : query.error ? (
        <StatePanel
          icon="wifi-off"
          title="Dossier indisponible"
          message="Ce dossier n’a pas pu être chargé ou vous n’y avez pas accès."
        />
      ) : !record || !hasPermission(activeWorkspace, `rec.${record.kind}`) ? (
        <StatePanel
          icon="lock"
          title="Dossier introuvable"
          message="Ce dossier n’existe pas ou votre rôle ne permet pas de le consulter."
        />
      ) : (
        <>
          <View style={styles.hero}>
            <View style={[styles.heroIcon, { backgroundColor: colors.accent }]}>
              <Feather name="file-text" size={21} color={colors.accentForeground} />
            </View>
            <Text style={[styles.eyebrow, { color: colors.mutedForeground }]}>
              {record.kind.replace(/[_-]/g, ' ').toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: colors.foreground }]}>{record.title}</Text>
            <StatusPill label={statusLabel(record.status)} positive={record.status === 'active'} />
          </View>
          <Surface style={styles.details}>
            <DetailRow label="Espace" value={activeWorkspace.name} />
            <DetailRow
              label="Date prévue"
              value={record.starts_at ? formatDate(record.starts_at) : 'Non précisée'}
            />
            <DetailRow label="Créé le" value={formatDate(record.created_at)} />
            {record.amount !== null ? (
              <DetailRow
                label="Montant"
                value={`${new Intl.NumberFormat('fr-FR').format(record.amount)} ${activeWorkspace.currency}`}
              />
            ) : null}
          </Surface>
        </>
      )}
    </AppScreen>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: colors.foreground }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  topLine: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  back: { alignItems: 'center', height: 42, justifyContent: 'center', width: 42 },
  topTitle: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  hero: { alignItems: 'flex-start', gap: 12, paddingVertical: 18 },
  heroIcon: { alignItems: 'center', borderRadius: 16, height: 48, justifyContent: 'center', width: 48 },
  eyebrow: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.15 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 25, letterSpacing: -0.7 },
  details: { gap: 16 },
  detailRow: { gap: 5 },
  detailLabel: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  detailValue: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
});
