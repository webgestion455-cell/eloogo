import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { ActionButton, DataField } from '@/src/components/ui';
import { useAuth } from '@/src/providers/auth-provider';
import { useColors } from '@/hooks/useColors';
import { requireSupabase } from '@/src/lib/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function ResetPasswordScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isLoading } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (!isLoading && !user) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Feather name="link-2" size={25} color={colors.accentForeground} />
        <Text style={[styles.message, { color: colors.foreground }]}>
          Vérifiez d’abord le code reçu par e-mail depuis l’écran de réinitialisation.
        </Text>
        <ActionButton
          label="Retour à la connexion"
          icon="arrow-left"
          variant="quiet"
          onPress={() => router.replace('/auth')}
        />
      </View>
    );
  }
  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accentForeground} />
      </View>
    );
  }
  if (message) return <Redirect href="/(tabs)" />;

  const save = async () => {
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirmation) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { error: updateError } = await requireSupabase().auth.updateUser({
        password,
      });
      if (updateError) throw updateError;
      setMessage('Votre mot de passe a été mis à jour.');
    } catch {
      setError('Le changement n’a pas abouti. Recommencez la vérification par e-mail et réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top + 12, 26), paddingBottom: insets.bottom + 24 },
        ]}
        bottomOffset={72}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retour"
          onPress={() => router.replace('/auth')}
          style={styles.back}
        >
          <Feather name="arrow-left" size={21} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.title, { color: colors.foreground }]}>
          Nouveau mot de passe
        </Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          Choisissez un mot de passe sécurisé pour votre compte ElooGo.
        </Text>
        <DataField
          label="Nouveau mot de passe"
          value={password}
          onChangeText={setPassword}
          placeholder="8 caractères minimum"
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
          testID="reset-password"
        />
        <DataField
          label="Confirmer le mot de passe"
          value={confirmation}
          onChangeText={setConfirmation}
          placeholder="Saisissez-le à nouveau"
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
          testID="reset-password-confirm"
        />
        {error ? (
          <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>
        ) : null}
        <ActionButton
          label={busy ? 'Mise à jour…' : 'Mettre à jour'}
          icon={busy ? undefined : 'check'}
          onPress={() => void save()}
          disabled={busy}
          testID="reset-password-save"
        />
        {busy ? <ActivityIndicator color={colors.accentForeground} /> : null}
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 20, paddingHorizontal: 22 },
  center: { alignItems: 'center', flex: 1, gap: 18, justifyContent: 'center', padding: 26 },
  back: { alignItems: 'center', alignSelf: 'flex-start', height: 42, justifyContent: 'center', width: 42 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 27, letterSpacing: -0.7, marginTop: 12 },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 20 },
  message: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  error: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 18 },
});
