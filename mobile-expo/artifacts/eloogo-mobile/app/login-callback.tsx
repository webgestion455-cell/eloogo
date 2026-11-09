import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/src/providers/auth-provider';
import { useColors } from '@/hooks/useColors';

export default function LoginCallbackScreen() {
  const colors = useColors();
  const { user, isLoading } = useAuth();
  if (user) return <Redirect href="/(tabs)" />;
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {isLoading ? <ActivityIndicator color={colors.accentForeground} /> : null}
      <Text style={[styles.text, { color: colors.foreground }]}>
        {isLoading
          ? 'Connexion sécurisée en cours…'
          : 'La connexion n’a pas abouti. Revenez à ElooGo et réessayez.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { alignItems: 'center', flex: 1, gap: 14, justifyContent: 'center', padding: 28 },
  text: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 21, textAlign: 'center' },
});
