import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter, Redirect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { ActionButton, AppScreen, PageHeading, Surface } from '@/src/components/ui';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';
import { requireSupabase } from '@/src/lib/supabase';

export default function ProfileScreen() {
  const colors = useColors();
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const { activeWorkspace, workspaces } = useWorkspace();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [error, setError] = useState('');
  const displayName =
    user?.user_metadata?.full_name?.toString().trim() || user?.email || 'Compte ElooGo';

  if (!isLoading && !user) return <Redirect href="/auth" />;

  const signOutOtherSessions = () => {
    Alert.alert(
      'Déconnecter les autres appareils ?',
      'Les autres sessions de votre compte seront fermées. Cet appareil restera connecté.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Déconnecter', style: 'destructive', onPress: () => {
          void (async () => {
            setError('');
            const { error: sessionError } = await requireSupabase().auth.signOut({ scope: 'others' });
            if (sessionError) setError('Impossible de fermer les autres sessions. Réessayez.');
            else Alert.alert('Sessions mises à jour', 'Les autres appareils ont été déconnectés.');
          })();
        } },
      ],
    );
  };

  const signOut = async () => {
    setError('');
    try {
      const { error: signOutError } = await requireSupabase().auth.signOut();
      if (signOutError) throw signOutError;
    } catch {
      setError('La déconnexion a échoué. Vérifiez votre connexion et réessayez.');
      setConfirmSignOut(false);
    }
  };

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
        <Text style={[styles.topTitle, { color: colors.foreground }]}>Mon profil</Text>
      </View>
      <PageHeading
        eyebrow="Compte"
        title="Vos informations"
        subtitle="Gérez votre identité et vos accès ElooGo."
      />

      <Surface style={styles.identityCard}>
        <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
          <Text style={[styles.avatarText, { color: colors.accentForeground }]}>
            {displayName.slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <View style={styles.identityCopy}>
          <Text numberOfLines={1} style={[styles.name, { color: colors.foreground }]}>
            {displayName}
          </Text>
          <Text numberOfLines={1} style={[styles.email, { color: colors.mutedForeground }]}>
            {user?.email ?? ''}
          </Text>
        </View>
      </Surface>

      <View style={styles.group}>
        <Text style={[styles.groupLabel, { color: colors.mutedForeground }]}>
          PRÉFÉRENCES
        </Text>
        <Surface style={styles.menuCard}>
          <MenuRow
            icon="edit-3"
            title="Modifier mon profil"
            subtitle="Mettre à jour votre nom"
            onPress={() => router.push('/profile/edit')}
          />
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
          <MenuRow
            icon="briefcase"
            title="Espace actif"
            subtitle={activeWorkspace?.name ?? 'Choisir un espace'}
            trailing={workspaces.length > 1 ? `${workspaces.length}` : undefined}
            onPress={() => router.push('/(tabs)/spaces')}
          />
        </Surface>
      </View>

      <View style={styles.group}>
        <Text style={[styles.groupLabel, { color: colors.mutedForeground }]}>
          SÉCURITÉ
        </Text>
        <Surface style={styles.menuCard}>
          <View style={styles.securityRow}>
            <View style={[styles.menuIcon, { backgroundColor: colors.successSoft }]}>
              <Feather name="shield" size={18} color={colors.success} />
            </View>
            <View style={styles.identityCopy}>
              <Text style={[styles.menuTitle, { color: colors.foreground }]}>
                Compte sécurisé
              </Text>
              <Text style={[styles.menuSubtitle, { color: colors.mutedForeground }]}>
                Authentification et session gérées par ElooGo.
              </Text>
            </View>
          </View>
          <View style={{ paddingBottom: 12 }}><ActionButton label="Déconnecter les autres appareils" icon="log-out" variant="quiet" onPress={signOutOtherSessions} /></View>
        </Surface>
      </View>

      {error ? (
        <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>
      ) : null}
      {confirmSignOut ? (
        <Surface style={styles.confirmCard}>
          <Text style={[styles.confirmTitle, { color: colors.foreground }]}>
            Se déconnecter de cet appareil ?
          </Text>
          <Text style={[styles.menuSubtitle, { color: colors.mutedForeground }]}>
            Vous devrez vous reconnecter pour accéder à vos espaces.
          </Text>
          <View style={styles.confirmActions}>
            <ActionButton
              label="Annuler"
              variant="quiet"
              onPress={() => setConfirmSignOut(false)}
            />
            <ActionButton
              label="Confirmer"
              icon="log-out"
              onPress={() => void signOut()}
            />
          </View>
        </Surface>
      ) : (
        <ActionButton
          label="Se déconnecter"
          icon="log-out"
          variant="quiet"
          onPress={() => setConfirmSignOut(true)}
          testID="profile-signout"
        />
      )}
      <Text style={[styles.version, { color: colors.mutedForeground }]}>
        ElooGo · 1.0
      </Text>
    </AppScreen>
  );
}

function MenuRow({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle: string;
  trailing?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.72 }]}
    >
      <View style={[styles.menuIcon, { backgroundColor: colors.secondary }]}>
        <Feather name={icon} size={17} color={colors.foreground} />
      </View>
      <View style={styles.identityCopy}>
        <Text style={[styles.menuTitle, { color: colors.foreground }]}>{title}</Text>
        <Text numberOfLines={1} style={[styles.menuSubtitle, { color: colors.mutedForeground }]}>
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
  topLine: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  back: { alignItems: 'center', height: 42, justifyContent: 'center', width: 42 },
  topTitle: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  identityCard: { alignItems: 'center', flexDirection: 'row', gap: 14, padding: 18 },
  avatar: { alignItems: 'center', borderRadius: 21, height: 54, justifyContent: 'center', width: 54 },
  avatarText: { fontFamily: 'Inter_700Bold', fontSize: 23 },
  identityCopy: { flex: 1, gap: 4 },
  name: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  email: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  group: { gap: 9 },
  groupLabel: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1 },
  menuCard: { paddingHorizontal: 14, paddingVertical: 2 },
  menuRow: { alignItems: 'center', flexDirection: 'row', gap: 11, minHeight: 69 },
  securityRow: { alignItems: 'center', flexDirection: 'row', gap: 11, minHeight: 69 },
  menuIcon: { alignItems: 'center', borderRadius: 11, height: 36, justifyContent: 'center', width: 36 },
  menuTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  menuSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16 },
  separator: { height: 1, marginLeft: 47 },
  trailing: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  error: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 18 },
  confirmCard: { gap: 12 },
  confirmTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  confirmActions: { flexDirection: 'row', gap: 9 },
  version: { fontFamily: 'Inter_400Regular', fontSize: 10, textAlign: 'center' },
});
