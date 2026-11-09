import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActionButton,
  LoadingPanel,
  StatePanel,
} from '@/src/components/ui';
import {
  getConversations,
  getMessages,
  hasPermission,
  sendMessage,
  subscribeToMessages,
} from '@/src/lib/data';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function ConversationScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id, tenantId } = useLocalSearchParams<{ id: string; tenantId?: string }>();
  const { user } = useAuth();
  const { activeWorkspace, workspaces, selectWorkspace } = useWorkspace();
  const workspaceReady = !tenantId || activeWorkspace?.id === tenantId;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  useEffect(() => {
    if (
      tenantId &&
      activeWorkspace &&
      activeWorkspace.id !== tenantId &&
      workspaces.some((workspace) => workspace.id === tenantId)
    ) {
      selectWorkspace(tenantId);
    }
  }, [tenantId, activeWorkspace?.id, workspaces, selectWorkspace]);
  const canView = activeWorkspace && workspaceReady
    ? hasPermission(activeWorkspace, 'messages.view')
    : false;
  const query = useQuery({
    queryKey: ['messages', activeWorkspace?.id, id],
    queryFn: () => getMessages(activeWorkspace!.id, String(id)),
    enabled: Boolean(activeWorkspace && workspaceReady && id && canView),
    staleTime: 10_000,
  });

  useEffect(() => {
    if (!activeWorkspace || !id || !canView) return;
    return subscribeToMessages(activeWorkspace.id, String(id), () => {
      void queryClient.invalidateQueries({
        queryKey: ['messages', activeWorkspace.id, id],
      });
      void queryClient.invalidateQueries({
        queryKey: ['conversations', activeWorkspace.id],
      });
    });
  }, [activeWorkspace?.id, id, canView, queryClient]);

  const conversationsQuery = useQuery({
    queryKey: ['conversations', activeWorkspace?.id],
    queryFn: () => getConversations(activeWorkspace!.id),
    enabled: Boolean(activeWorkspace && workspaceReady && canView),
    staleTime: 15_000,
  });
  const conversation = conversationsQuery.data?.find(
    (item) => item.id === String(id),
  );

  const displayMessages = useMemo(
    () => [...(query.data ?? [])].reverse(),
    [query.data],
  );
  const sendPermission =
    conversation?.type === 'customer_chat'
      ? 'messages.manage'
      : 'messages.send';
  const canSend =
    Boolean(activeWorkspace && user && conversation) &&
    Boolean(activeWorkspace && hasPermission(activeWorkspace, sendPermission)) &&
    conversation?.status !== 'resolved';

  if (!activeWorkspace) return <Redirect href="/(tabs)/spaces" />;

  const submit = async () => {
    const body = draft.trim();
    if (!body || body.length > 4000 || !user || sending || !canSend) return;
    setSending(true);
    setSendError('');
    try {
      await sendMessage(activeWorkspace.id, String(id), user.id, body);
      setDraft('');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['messages', activeWorkspace.id, id],
        }),
        queryClient.invalidateQueries({
          queryKey: ['conversations', activeWorkspace.id],
        }),
      ]);
    } catch {
      setSendError(
        'Message non envoyé. Vérifiez votre accès à cette conversation puis réessayez.',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.background }]}
      behavior="padding"
      keyboardVerticalOffset={0}
    >
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retour aux messages"
          onPress={() => router.back()}
          style={styles.back}
        >
          <Feather name="arrow-left" size={21} color={colors.foreground} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={[styles.headerTitle, { color: colors.foreground }]}>
            Conversation
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.mutedForeground }]}>
            {activeWorkspace.name}
          </Text>
        </View>
      </View>

      {!canView ? (
        <View style={styles.stateWrap}>
          <StatePanel
            icon="lock"
            title="Accès non disponible"
            message="Votre rôle ne permet pas d’afficher cette conversation."
          />
        </View>
      ) : query.isLoading ? (
        <View style={styles.stateWrap}>
          <LoadingPanel label="Chargement des messages…" />
        </View>
      ) : query.error ? (
        <View style={styles.stateWrap}>
          <StatePanel
            icon="wifi-off"
            title="Messages indisponibles"
            message="La conversation n’a pas pu être chargée. Revenez à la liste et réessayez."
            action={
              <ActionButton
                label="Réessayer"
                icon="refresh-cw"
                variant="quiet"
                onPress={() => void query.refetch()}
              />
            }
          />
        </View>
      ) : (
        <FlatList
          inverted
          data={displayMessages}
          keyExtractor={(item) => item.id}
          scrollEnabled={displayMessages.length > 0}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.messageList,
            displayMessages.length === 0 && styles.emptyList,
          ]}
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Aucun message. Vous pouvez démarrer la conversation.
            </Text>
          }
          renderItem={({ item }) => {
            const mine = item.sender_id === user?.id;
            return (
              <View
                style={[
                  styles.messageRow,
                  mine ? styles.mineRow : styles.theirRow,
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: mine ? colors.primary : colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.messageText,
                      { color: mine ? colors.primaryForeground : colors.foreground },
                    ]}
                  >
                    {item.deleted_at ? 'Message supprimé' : item.body}
                  </Text>
                  <Text
                    style={[
                      styles.messageTime,
                      { color: mine ? colors.heroMuted : colors.mutedForeground },
                    ]}
                  >
                    {item.created_at
                      ? new Intl.DateTimeFormat('fr-FR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(item.created_at))
                      : ''}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}

      {canSend && canView ? (
        <View
          style={[
            styles.composerWrap,
            {
              borderTopColor: colors.border,
              paddingBottom: insets.bottom + (insets.bottom ? 6 : 12),
              backgroundColor: colors.background,
            },
          ]}
        >
          {sendError ? (
            <Text style={[styles.sendError, { color: colors.destructive }]}>
              {sendError}
            </Text>
          ) : null}
          <View
            style={[
              styles.composer,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Écrire un message…"
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={4000}
              returnKeyType="default"
              blurOnSubmit={false}
              accessibilityLabel="Écrire un message"
              testID="message-composer"
              style={[styles.composerInput, { color: colors.foreground }]}
              onSubmitEditing={() => {
                Keyboard.dismiss();
                void submit();
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Envoyer le message"
              testID="send-message"
              disabled={!draft.trim() || sending}
              onPress={() => void submit()}
              style={({ pressed }) => [
                styles.sendButton,
                { backgroundColor: colors.accentForeground },
                (!draft.trim() || sending) && styles.sendDisabled,
                pressed && { opacity: 0.8 },
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Feather name="arrow-up" size={19} color={colors.primaryForeground} />
              )}
            </Pressable>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { alignItems: 'center', borderBottomWidth: 1, flexDirection: 'row', gap: 9, paddingBottom: 12, paddingHorizontal: 14 },
  back: { alignItems: 'center', height: 42, justifyContent: 'center', width: 42 },
  headerCopy: { flex: 1, gap: 3 },
  headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  headerSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  stateWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  messageList: { gap: 10, paddingHorizontal: 16, paddingVertical: 18 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13, textAlign: 'center' },
  messageRow: { flexDirection: 'row', width: '100%' },
  mineRow: { justifyContent: 'flex-end' },
  theirRow: { justifyContent: 'flex-start' },
  bubble: { borderRadius: 18, borderWidth: 1, maxWidth: '84%', paddingHorizontal: 14, paddingVertical: 10 },
  messageText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  messageTime: { alignSelf: 'flex-end', fontFamily: 'Inter_400Regular', fontSize: 9, marginTop: 5 },
  composerWrap: { borderTopWidth: 1, gap: 6, paddingHorizontal: 13, paddingTop: 10 },
  composer: { alignItems: 'flex-end', borderRadius: 22, borderWidth: 1, flexDirection: 'row', gap: 8, padding: 6 },
  composerInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, maxHeight: 112, minHeight: 40, paddingHorizontal: 10, paddingTop: 10 },
  sendButton: { alignItems: 'center', borderRadius: 17, height: 36, justifyContent: 'center', width: 36 },
  sendDisabled: { opacity: 0.45 },
  sendError: { fontFamily: 'Inter_500Medium', fontSize: 11, paddingHorizontal: 5 },
});
