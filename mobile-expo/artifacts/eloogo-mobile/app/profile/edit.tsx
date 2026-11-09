import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { ActionButton, DataField } from '@/src/components/ui';
import { useAuth } from '@/src/providers/auth-provider';
import { useColors } from '@/hooks/useColors';
import { requireSupabase } from '@/src/lib/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function EditProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const [name, setName] = useState(
    user?.user_metadata?.full_name?.toString() ?? '',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!user) return <Redirect href="/auth" />;

  const save = async () => {
    const value = name.trim();
    if (value.length < 2) {
      setError('Saisissez un nom d’au moins deux caractères.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const client = requireSupabase();
      const { error: profileError } = await client.from('profiles').upsert(
        { id: user.id, full_name: value },
        { onConflict: 'id' },
      );
      if (profileError) throw profileError;
      const { error: authError } = await client.auth.updateUser({
        data: { full_name: value },
      });
      if (authError) throw authError;
      router.back();
    } catch {
      setError('Impossible d’enregistrer le profil. Vérifiez votre accès puis réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top + 10, 24), paddingBottom: insets.bottom + 24 },
        ]}
        bottomOffset={70}
        keyboardShouldPersistTaps="handled"
      >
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
            Modifier mon profil
          </Text>
        </View>
        <View style={styles.intro}>
          <Text style={[styles.heading, { color: colors.foreground }]}>
            Votre identité ElooGo
          </Text>
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
            Ce nom sera utilisé dans vos espaces professionnels.
          </Text>
        </View>
        <DataField
          label="Nom complet"
          value={name}
          onChangeText={setName}
          placeholder="Votre nom"
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          testID="profile-name"
        />
        {error ? (
          <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>
        ) : null}
        <ActionButton
          label={busy ? 'Enregistrement…' : 'Enregistrer les changements'}
          icon={busy ? undefined : 'check'}
          onPress={() => void save()}
          disabled={busy}
          testID="profile-save"
        />
        {busy ? <ActivityIndicator color={colors.accentForeground} /> : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 22, paddingHorizontal: 22 },
  topLine: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  back: { alignItems: 'center', height: 42, justifyContent: 'center', width: 42 },
  topTitle: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  intro: { gap: 8, marginTop: 18 },
  heading: { fontFamily: 'Inter_700Bold', fontSize: 27, letterSpacing: -0.7 },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  error: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 18 },
});
