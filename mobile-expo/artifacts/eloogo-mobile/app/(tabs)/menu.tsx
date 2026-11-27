import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppScreen, PageHeading, Surface } from '@/src/components/ui';
import { hasPermission, roleLabel, sectorLabel } from '@/src/lib/data';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function MenuScreen() {
  const colors = useColors();
  const router = useRouter();
  const { user } = useAuth();
  const { activeWorkspace, workspaces } = useWorkspace();
  const displayName =
    user?.user_metadata?.full_name?.toString().trim() ||
    user?.email?.split('@')[0] ||
    'Compte ElooGo';
  const initial = displayName.trim().slice(0, 1).toUpperCase() || 'E';

  return (
    <AppScreen>
      <PageHeading
        eyebrow="ElooGo"
        title="Menu"
        subtitle="Retrouvez votre compte et les principaux accès de votre espace."
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ouvrir mon profil"
        testID="menu-profile"
        onPress={() => router.push('/profile')}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Surface style={styles.accountCard}>
          <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
            <Text style={[styles.avatarText, { color: colors.accentForeground }]}>
              {initial}
            </Text>
          </View>
          <View style={styles.accountCopy}>
            <Text numberOfLines={1} style={[styles.accountName, { color: colors.foreground }]}>
              {displayName}
            </Text>
            <Text numberOfLines={1} style={[styles.accountEmail, { color: colors.mutedForeground }]}>
              {user?.email ?? ''}
            </Text>
            <Text style={[styles.accountAction, { color: colors.accentForeground }]}>
              Mon profil et mes paramètres
            </Text>
          </View>
          <Feather name="chevron-right" size={19} color={colors.mutedForeground} />
        </Surface>
      </Pressable>

      <View style={styles.group}>
        <Text style={[styles.groupLabel, { color: colors.mutedForeground }]}>
          ESPACE DE TRAVAIL
        </Text>
        <Surface style={styles.menuCard}>
          <MenuRow
            icon="briefcase"
            title={activeWorkspace?.name ?? 'Aucun espace sélectionné'}
            subtitle={
              activeWorkspace
                ? sectorLabel(activeWorkspace.sector) + ' · ' + roleLabel(activeWorkspace.role)
                : 'Consulter les espaces associés à votre compte'
            }
            trailing={workspaces.length > 1 ? String(workspaces.length) : undefined}
            onPress={() => router.push('/(tabs)/spaces')}
            testID="menu-spaces"
          />
        </Surface>
      </View>

      <View style={styles.group}>
        <Text style={[styles.groupLabel, { color: colors.mutedForeground }]}>
          ACCÈS RAPIDES
        </Text>
        <Surface style={styles.menuCard}>
          {activeWorkspace && hasPermission(activeWorkspace, 'team.manage') ? <>
            <MenuRow icon="users" title="Équipe & collaborateurs" subtitle="Gérer les membres, rôles et accès" onPress={() => router.push('/team' as any)} testID="menu-team" />
            <View style={[styles.separator, { backgroundColor: colors.border }]} />
          </> : null}
          {activeWorkspace && ['commerce','fashion','retail','shop'].includes(activeWorkspace.sector) && hasPermission(activeWorkspace, 'orders.view') ? <>
            <MenuRow icon="shopping-bag" title="Commandes clients" subtitle="Suivre les commandes de la boutique" onPress={() => router.push('/orders' as any)} testID="menu-orders" />
            <View style={[styles.separator, { backgroundColor: colors.border }]} />
          </> : null}
          {activeWorkspace?.sector === 'restaurant' && (hasPermission(activeWorkspace, 'menu.manage') || hasPermission(activeWorkspace, 'orders.view') || hasPermission(activeWorkspace, 'reservations.manage')) ? <>
            <MenuRow icon="coffee" title="Gestion du restaurant" subtitle="Carte, commandes, salle, stocks et caisse" onPress={() => router.push('/restaurant' as any)} testID="menu-restaurant" />
            <View style={[styles.separator, { backgroundColor: colors.border }]} />
          </> : null}
          <MenuRow
            icon="file-text"
            title="Activité et dossiers"
            subtitle="Consulter les opérations accessibles"
            onPress={() => router.push('/(tabs)/records')}
            testID="menu-activity"
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <MenuRow
            icon="grid"
            title="Modules métier"
            subtitle="Accéder aux outils de gestion de votre secteur"
            onPress={() => router.push('/modules' as any)}
            testID="menu-modules"
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <MenuRow
            icon="message-circle"
            title="Messages"
            subtitle="Retrouver vos conversations"
            onPress={() => router.push('/(tabs)/messages')}
            testID="menu-messages"
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <MenuRow
            icon="bell"
            title="Notifications"
            subtitle="Gérer les alertes et notifications sur cet appareil"
            onPress={() => router.push('/(tabs)/notifications')}
            testID="menu-notifications"
          />
        </Surface>
      </View>

      <Surface style={styles.aboutCard}>
        <View style={styles.aboutMark}>
          <Feather name="smartphone" size={17} color={colors.accentForeground} />
        </View>
        <View style={styles.aboutCopy}>
          <Text style={[styles.aboutTitle, { color: colors.foreground }]}>
            ElooGo
          </Text>
          <Text style={[styles.aboutSubtitle, { color: colors.mutedForeground }]}>
            Version {Constants.expoConfig?.version ?? '1.0.0'}
          </Text>
        </View>
      </Surface>
    </AppScreen>
  );
}

function MenuRow({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
  testID,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle: string;
  trailing?: string;
  onPress: () => void;
  testID: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.secondary }]}>
        <Feather name={icon} size={17} color={colors.foreground} />
      </View>
      <View style={styles.rowCopy}>
        <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.foreground }]}>
          {title}
        </Text>
        <Text numberOfLines={2} style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
          {subtitle}
        </Text>
      </View>
      {trailing ? (
        <Text style={[styles.trailing, { color: colors.mutedForeground }]}>{trailing}</Text>
      ) : null}
      <Feather name="chevron-right" size={17} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.76 },
  accountCard: { alignItems: 'center', flexDirection: 'row', gap: 13, padding: 15 },
  avatar: { alignItems: 'center', borderRadius: 18, height: 52, justifyContent: 'center', width: 52 },
  avatarText: { fontFamily: 'Inter_700Bold', fontSize: 22 },
  accountCopy: { flex: 1, gap: 4, minWidth: 0 },
  accountName: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  accountEmail: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  accountAction: { fontFamily: 'Inter_600SemiBold', fontSize: 11, marginTop: 2 },
  group: { gap: 9 },
  groupLabel: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.05, paddingHorizontal: 3 },
  menuCard: { paddingHorizontal: 13, paddingVertical: 2 },
  menuRow: { alignItems: 'center', flexDirection: 'row', gap: 11, minHeight: 70, paddingVertical: 11 },
  rowIcon: { alignItems: 'center', borderRadius: 12, height: 40, justifyContent: 'center', width: 40 },
  rowCopy: { flex: 1, gap: 4, minWidth: 0 },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  rowSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16 },
  trailing: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 51 },
  aboutCard: { alignItems: 'center', flexDirection: 'row', gap: 11, padding: 14 },
  aboutMark: { alignItems: 'center', backgroundColor: '#ede9fe', borderRadius: 12, height: 38, justifyContent: 'center', width: 38 },
  aboutCopy: { gap: 3 },
  aboutTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  aboutSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 11 },
});
