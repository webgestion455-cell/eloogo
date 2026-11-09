import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { requireSupabase } from '@/src/lib/supabase';

export async function getNativePushStatus(tenantId: string, userId: string) {
  if (Platform.OS === 'web') return false;
  const permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') return false;
  const { data, error } = await requireSupabase()
    .from('expo_push_subscriptions')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .eq('is_enabled', true)
    .limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}

export async function enableNativePush(tenantId: string, userId: string) {
  if (Platform.OS === 'web') {
    return { enabled: false, reason: 'unsupported' as const };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Notifications ElooGo',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#7C3AED',
    });
  }

  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') {
    permission = await Notifications.requestPermissionsAsync();
  }
  if (permission.status !== 'granted') {
    return { enabled: false, reason: 'permission_denied' as const };
  }

  const projectId =
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('Configuration du projet Expo introuvable.');

  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const { error } = await requireSupabase()
    .from('expo_push_subscriptions')
    .upsert(
      {
        user_id: userId,
        tenant_id: tenantId,
        expo_push_token: token.data,
        platform,
        is_enabled: true,
        last_used_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,tenant_id,expo_push_token' },
    );
  if (error) throw error;
  return { enabled: true as const, token: token.data };
}

export async function disableNativePush(tenantId: string, userId: string) {
  if (Platform.OS === 'web') return;
  const projectId =
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) return;
  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await requireSupabase()
    .from('expo_push_subscriptions')
    .update({ is_enabled: false, last_used_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .eq('expo_push_token', token.data);
  if (error) throw error;
}
