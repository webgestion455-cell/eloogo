import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { useRouter, Redirect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { ActionButton, BrandHeader, DataField, Surface } from '@/src/components/ui';
import {
  completeAuthFromUrl,
  isSupabaseConfigured,
  requireSupabase,
} from '@/src/lib/supabase';
import { useAuth } from '@/src/providers/auth-provider';
import { useColors } from '@/hooks/useColors';
import { GoogleMark } from '@/src/components/GoogleMark';
import { FacebookMark } from '@/src/components/FacebookMark';

type AuthMode = 'login' | 'register' | 'reset';
const LOGIN_REDIRECT = 'app.eloogo://login-callback/';

export default function AuthScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetCodeSent, setResetCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (authLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accentForeground} />
      </View>
    );
  }
  if (user) return <Redirect href="/(tabs)" />;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setResetCode('');
    setResetCodeSent(false);
    setError('');
    setMessage('');
  };

  const friendlyError = (source: unknown) => {
    const raw = source instanceof Error ? source.message : String(source);
    const value = raw.toLowerCase();
    if (value.includes('invalid login credentials')) {
      return 'Adresse e-mail ou mot de passe incorrect.';
    }
    if (value.includes('email not confirmed')) {
      return 'Confirmez votre adresse e-mail avant de vous connecter.';
    }
    if (value.includes('provider is not enabled') || value.includes('unsupported provider')) {
      return 'Ce fournisseur de connexion n’est pas encore activé dans Supabase Auth.';
    }
    if (value.includes('network') || value.includes('fetch')) {
      return 'Connexion réseau indisponible. Vérifiez votre accès puis réessayez.';
    }
    return raw;
  };

  const submit = async () => {
    setError('');
    setMessage('');
    if (!isSupabaseConfigured) {
      setError('La configuration de connexion ElooGo est indisponible.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Saisissez une adresse e-mail valide.');
      return;
    }
    if (mode === 'reset' && resetCodeSent && !/^\d{6}$/.test(resetCode.trim())) {
      setError('Saisissez le code à 6 chiffres reçu par e-mail.');
      return;
    }
    if (mode !== 'reset' && password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (mode === 'register' && name.trim().length < 2) {
      setError('Saisissez votre nom complet.');
      return;
    }

    setBusy(true);
    try {
      const auth = requireSupabase().auth;
      if (mode === 'register') {
        const { data, error: authError } = await auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (authError) throw authError;
        if (!data.session) {
          setMessage(
            'Votre compte est créé. Consultez votre boîte mail pour confirmer votre adresse.',
          );
        }
      } else if (mode === 'reset') {
        if (!resetCodeSent) {
          const { error: authError } = await auth.resetPasswordForEmail(email.trim());
          if (authError) throw authError;
          setResetCodeSent(true);
          setMessage(
            'Si cette adresse est enregistrée, un code de vérification à 6 chiffres vient de lui être envoyé.',
          );
        } else {
          const { error: verifyError } = await auth.verifyOtp({
            email: email.trim(),
            token: resetCode.trim(),
            type: 'recovery',
          });
          if (verifyError) throw verifyError;
          router.replace('/reset-password');
        }
      } else {
        const { error: authError } = await auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        router.replace('/(tabs)');
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (cause) {
      setError(friendlyError(cause));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBusy(false);
    }
  };

  const continueWithSocial = async (provider: 'google' | 'facebook') => {
    setError('');
    setMessage('');
    if (!isSupabaseConfigured) {
      setError('La configuration de connexion ElooGo est indisponible.');
      return;
    }
    setBusy(true);
    try {
      const { data, error: authError } =
        await requireSupabase().auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: LOGIN_REDIRECT,
            skipBrowserRedirect: true,
          },
        });
      if (authError) throw authError;
      if (!data.url) {
        throw new Error(`Le lien de connexion ${provider === 'facebook' ? 'Facebook' : 'Google'} est indisponible.`);
      }
      const result = await WebBrowser.openAuthSessionAsync(
        data.url,
        LOGIN_REDIRECT,
      );
      if (result.type === 'success') {
        await completeAuthFromUrl(result.url);
        router.replace('/login-callback');
      }
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  const isReset = mode === 'reset';
  const isRegister = mode === 'register';

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top + 18, 36),
            paddingBottom: Math.max(insets.bottom + 28, 32),
          },
        ]}
        bottomOffset={68}
        keyboardShouldPersistTaps="handled"
      >
        <BrandHeader />
        <View style={styles.hero}>
          <View style={[styles.kicker, { backgroundColor: colors.accent }]}>
            <View style={[styles.kickerDot, { backgroundColor: colors.accentForeground }]} />
            <Text style={[styles.kickerText, { color: colors.accentForeground }]}>
              GESTION PROFESSIONNELLE
            </Text>
          </View>
          <Text style={[styles.title, { color: colors.foreground }]}>
            Votre activité,{'\n'}en mouvement.
          </Text>
          <Text style={[styles.intro, { color: colors.mutedForeground }]}>
            Retrouvez vos espaces, vos équipes et vos opérations ElooGo dans une
            seule application.
          </Text>
        </View>

        <Surface style={styles.formCard}>
          <Text style={[styles.formTitle, { color: colors.foreground }]}>
            {isReset
              ? 'Réinitialiser le mot de passe'
              : isRegister
                ? 'Créer votre compte'
                : 'Bon retour'}
          </Text>
          <Text style={[styles.formSubtitle, { color: colors.mutedForeground }]}>
            {isReset
              ? 'Recevez un code de vérification par e-mail, puis choisissez un nouveau mot de passe.'
              : isRegister
                ? 'Un accès unique à tous vos espaces professionnels.'
                : 'Connectez-vous pour retrouver votre activité.'}
          </Text>
          <View style={styles.fields}>
            {isRegister ? (
              <DataField
                label="Nom complet"
                value={name}
                onChangeText={setName}
                placeholder="Votre nom"
                autoCapitalize="words"
                returnKeyType="next"
                testID="auth-name"
              />
            ) : null}
            <DataField
              label="Adresse e-mail"
              value={email}
              onChangeText={setEmail}
              placeholder="vous@entreprise.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType={isReset ? 'send' : 'next'}
              testID="auth-email"
            />
            {isReset && resetCodeSent ? (
              <DataField
                label="Code de vérification"
                value={resetCode}
                onChangeText={setResetCode}
                placeholder="Code à 6 chiffres"
                keyboardType="number-pad"
                maxLength={6}
                autoCapitalize="none"
                testID="auth-reset-code"
              />
            ) : null}
            {!isReset ? (
              <DataField
                label="Mot de passe"
                value={password}
                onChangeText={setPassword}
                placeholder="8 caractères minimum"
                secureTextEntry
                autoCapitalize="none"
                textContentType={isRegister ? 'newPassword' : 'password'}
                onSubmitEditing={submit}
                testID="auth-password"
              />
            ) : null}
          </View>

          {error ? (
            <View style={[styles.feedback, { backgroundColor: colors.errorSoft }]}>
              <Text style={[styles.feedbackText, { color: colors.destructive }]}>
                {error}
              </Text>
            </View>
          ) : null}
          {message ? (
            <View style={[styles.feedback, { backgroundColor: colors.successSoft }]}>
              <Text style={[styles.feedbackText, { color: colors.success }]}>
                {message}
              </Text>
            </View>
          ) : null}

          <ActionButton
            label={
              busy
                ? 'Patientez…'
                : isReset
                  ? resetCodeSent ? 'Vérifier le code' : 'Envoyer le code'
                  : isRegister
                    ? 'Créer mon compte'
                    : 'Se connecter'
            }
            icon={isReset ? (resetCodeSent ? 'check' : 'send') : isRegister ? 'user-plus' : 'arrow-right'}
            onPress={() => void submit()}
            disabled={busy}
            testID="auth-submit"
          />
          {busy ? <ActivityIndicator color={colors.accentForeground} /> : null}

          {mode === 'login' ? (
            <Pressable
              accessibilityRole="button"
              testID="auth-forgot-password"
              onPress={() => switchMode('reset')}
              style={styles.textAction}
            >
              <Text style={[styles.textActionLabel, { color: colors.accentForeground }]}>
                Mot de passe oublié ?
              </Text>
            </Pressable>
          ) : null}

          {!isReset ? (
            <>
              <View style={styles.dividerRow}>
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
                <Text style={[styles.dividerText, { color: colors.mutedForeground }]}>
                  OU
                </Text>
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
              </View>
              <View style={styles.socialButtons}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Continuer avec Google"
                  testID="auth-google"
                  disabled={busy}
                  onPress={() => void continueWithSocial('google')}
                  style={({ pressed }) => [
                    styles.googleButton,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      opacity: busy ? 0.55 : pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <GoogleMark size={20} />
                  <Text style={[styles.googleButtonText, { color: colors.foreground }]}>
                    Google
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Continuer avec Facebook"
                  testID="auth-facebook"
                  disabled={busy}
                  onPress={() => void continueWithSocial('facebook')}
                  style={({ pressed }) => [
                    styles.googleButton,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      opacity: busy ? 0.55 : pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <FacebookMark size={20} />
                  <Text style={[styles.googleButtonText, { color: colors.foreground }]}>
                    Facebook
                  </Text>
                </Pressable>
              </View>
            </>
          ) : null}

          <View style={styles.switchRow}>
            <Text style={[styles.switchText, { color: colors.mutedForeground }]}>
              {isReset
                ? 'Vous avez retrouvé votre accès ?'
                : isRegister
                  ? 'Vous avez déjà un compte ?'
                  : 'Vous découvrez ElooGo ?'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                switchMode(isReset || isRegister ? 'login' : 'register')
              }
            >
              <Text style={[styles.switchLink, { color: colors.accentForeground }]}>
                {isReset ? 'Connexion' : isRegister ? 'Connexion' : 'Créer un compte'}
              </Text>
            </Pressable>
          </View>
        </Surface>
        <Text style={[styles.securityNote, { color: colors.mutedForeground }]}>
          Vos accès et vos données restent protégés par les règles de sécurité
          ElooGo.
        </Text>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  socialButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  googleButton: { alignItems: 'center', borderRadius: 15, borderWidth: 1, flex: 1, flexDirection: 'row', gap: 10, justifyContent: 'center', minHeight: 50, minWidth: 112, paddingHorizontal: 12 },
  googleButtonText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  root: { flex: 1 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  content: { gap: 28, paddingHorizontal: 22 },
  hero: { gap: 13, paddingTop: 9 },
  kicker: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 100,
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  kickerDot: { borderRadius: 4, height: 7, width: 7 },
  kickerText: { fontFamily: 'Inter_700Bold', fontSize: 9, letterSpacing: 1 },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 37,
    letterSpacing: -1.7,
    lineHeight: 42,
  },
  intro: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 23, maxWidth: 340 },
  formCard: { gap: 18, padding: 20 },
  formTitle: { fontFamily: 'Inter_700Bold', fontSize: 21, letterSpacing: -0.4 },
  formSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, marginTop: -12 },
  fields: { gap: 15 },
  feedback: { borderRadius: 12, padding: 12 },
  feedbackText: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 18 },
  textAction: { alignSelf: 'flex-end', paddingVertical: 4 },
  textActionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  dividerRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  divider: { flex: 1, height: 1 },
  dividerText: { fontFamily: 'Inter_700Bold', fontSize: 9, letterSpacing: 1 },
  switchRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 5, justifyContent: 'center' },
  switchText: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  switchLink: { fontFamily: 'Inter_700Bold', fontSize: 12 },
  securityNote: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 17, paddingHorizontal: 12, textAlign: 'center' },
});
