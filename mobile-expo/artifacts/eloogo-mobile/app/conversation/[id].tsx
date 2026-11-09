import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import * as DocumentPicker from 'expo-document-picker';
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
import {
  createMobileMessageMediaUpload,
  getMobileMessageMediaUrl,
  inferMessageMediaType,
  MESSAGE_MEDIA_TYPES,
  uploadMobileMessageMedia,
} from '@/src/lib/message-media';

type SelectedAttachment = {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
};

type MessageAttachment = {
  path: string;
  mimeType: string;
  fileName: string;
};

function parseMessageAttachment(body: string) {
  const match = body.match(/^ELGOMEDIA1:([^\n]+)(?:\n\n([\s\S]*))?$/);
  if (!match) return null;
  try {
    const value = JSON.parse(decodeURIComponent(match[1])) as Partial<MessageAttachment>;
    if (
      typeof value.path !== 'string' ||
      typeof value.mimeType !== 'string' ||
      typeof value.fileName !== 'string'
    ) return null;
    return { attachment: value as MessageAttachment, text: match[2] ?? '' };
  } catch {
    return null;
  }
}

function MessageContent({
  body,
  tenantId,
  conversationId,
  mine,
  textColor,
}: {
  body: string;
  tenantId: string;
  conversationId: string;
  mine: boolean;
  textColor: string;
}) {
  const parsed = parseMessageAttachment(body);
  const mediaQuery = useQuery({
    queryKey: ['mobile-message-media-url', tenantId, conversationId, parsed?.attachment.path],
    queryFn: () => getMobileMessageMediaUrl({
      tenantId,
      conversationId,
      path: parsed!.attachment.path,
    }),
    enabled: Boolean(parsed),
    staleTime: 25 * 60 * 1000,
    retry: 1,
  });

  const attachment = parsed?.attachment;
  const url = mediaQuery.data?.url;
  return (
    <View style={styles.messageContent}>
      {attachment ? (
        mediaQuery.isLoading ? (
          <View style={styles.attachmentLoading}>
            <ActivityIndicator size="small" color={textColor} />
            <Text style={[styles.attachmentLabel, { color: textColor }]}>Chargement de la pièce jointe…</Text>
          </View>
        ) : attachment.mimeType.startsWith('image/') && url ? (
          <Image source={{ uri: url }} resizeMode="contain" style={styles.attachmentImage} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ouvrir la pièce jointe ${attachment.fileName}`}
            disabled={!url}
            onPress={() => { if (url) void Linking.openURL(url); }}
            style={[styles.attachmentLink, { borderColor: mine ? 'rgba(255,255,255,0.28)' : '#d9dce3' }]}
          >
            <Feather
              name={attachment.mimeType.startsWith('audio/') ? 'headphones' : 'file-text'}
              size={17}
              color={textColor}
            />
            <Text numberOfLines={2} style={[styles.attachmentLabel, { color: textColor }]}>
              {attachment.fileName}
            </Text>
            <Feather name="external-link" size={14} color={textColor} />
          </Pressable>
        )
      ) : null}
      {parsed?.text ? (
        <Text style={[styles.messageText, { color: textColor }]}>{parsed.text}</Text>
      ) : !parsed ? (
        <Text style={[styles.messageText, { color: textColor }]}>{body}</Text>
      ) : null}
    </View>
  );
}

export default function ConversationScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id, tenantId } = useLocalSearchParams<{ id: string; tenantId?: string }>();
  const { user } = useAuth();
  const { activeWorkspace, workspaces, selectWorkspace, isLoading: workspacesLoading } = useWorkspace();
  const { tenantSlug } = useLocalSearchParams<{ tenantSlug?: string }>();
  const targetWorkspace = tenantId
    ? workspaces.find((workspace) => workspace.id === tenantId)
    : tenantSlug
      ? workspaces.find((workspace) => workspace.slug === tenantSlug)
      : undefined;
  const workspaceTargetId = tenantId || targetWorkspace?.id;
  const workspaceReady = (!tenantId && !tenantSlug) || activeWorkspace?.id === workspaceTargetId;
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<SelectedAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  useEffect(() => {
    if (
      workspaceTargetId &&
      activeWorkspace &&
      activeWorkspace.id !== workspaceTargetId &&
      workspaces.some((workspace) => workspace.id === workspaceTargetId)
    ) {
      selectWorkspace(workspaceTargetId);
    }
  }, [workspaceTargetId, activeWorkspace?.id, workspaces, selectWorkspace]);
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

  if (!activeWorkspace && workspacesLoading) {
    return <View style={[styles.stateWrap, { backgroundColor: colors.background }]}><LoadingPanel label="Ouverture de votre espace…" /></View>;
  }
  if (!activeWorkspace) return <Redirect href="/(tabs)/spaces" />;
  if (!workspaceReady) {
    return <View style={[styles.stateWrap, { backgroundColor: colors.background }]}><LoadingPanel label="Ouverture de la conversation…" /></View>;
  }

  const pickAttachment = async () => {
    if (sending || !canSend) return;
    setSendError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const mimeType = inferMessageMediaType(asset.name, asset.mimeType);
      if (!(MESSAGE_MEDIA_TYPES as readonly string[]).includes(mimeType)) {
        setSendError('Format non pris en charge. Choisissez une image, un audio ou un document courant.');
        return;
      }
      const size = asset.size ?? (await fetch(asset.uri).then((response) => response.blob()).then((blob) => blob.size));
      if (!size || size > 5 * 1024 * 1024) {
        setSendError('La pièce jointe doit peser au maximum 5 Mo.');
        return;
      }
      setAttachment({
        uri: asset.uri,
        name: asset.name,
        mimeType,
        size,
      });
    } catch {
      setSendError('Impossible d’ouvrir les fichiers de cet appareil.');
    }
  };

  const submit = async () => {
    const body = draft.trim();
    if ((!body && !attachment) || body.length > 4000 || !user || sending || !canSend) return;
    setSending(true);
    setSendError('');
    try {
      let messageBody = body;
      if (attachment) {
        const media = await createMobileMessageMediaUpload({
          tenantId: activeWorkspace.id,
          conversationId: String(id),
          mimeType: attachment.mimeType,
          fileName: attachment.name,
          size: attachment.size,
        });
        await uploadMobileMessageMedia({ uri: attachment.uri, media });
        const metadata = encodeURIComponent(JSON.stringify({
          path: media.path,
          mimeType: media.mimeType,
          fileName: media.fileName,
        }));
        messageBody = `ELGOMEDIA1:${metadata}${body ? `\n\n${body}` : ''}`;
      }
      await sendMessage(activeWorkspace.id, String(id), user.id, messageBody);
      setDraft('');
      setAttachment(null);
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
                  {item.deleted_at ? (
                    <Text style={[styles.messageText, { color: mine ? colors.primaryForeground : colors.foreground }]}>
                      Message supprimé
                    </Text>
                  ) : (
                    <MessageContent
                      body={item.body}
                      tenantId={activeWorkspace.id}
                      conversationId={String(id)}
                      mine={mine}
                      textColor={mine ? colors.primaryForeground : colors.foreground}
                    />
                  )}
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
          {attachment ? (
            <View style={[styles.selectedAttachment, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Feather name={attachment.mimeType.startsWith('image/') ? 'image' : attachment.mimeType.startsWith('audio/') ? 'headphones' : 'file-text'} size={16} color={colors.foreground} />
              <View style={styles.selectedAttachmentCopy}>
                <Text numberOfLines={1} style={[styles.attachmentLabel, { color: colors.foreground }]}>{attachment.name}</Text>
                <Text style={[styles.attachmentSize, { color: colors.mutedForeground }]}>{(attachment.size / (1024 * 1024)).toFixed(1)} Mo</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Retirer la pièce jointe" onPress={() => setAttachment(null)} style={styles.removeAttachment}>
                <Feather name="x" size={17} color={colors.mutedForeground} />
              </Pressable>
            </View>
          ) : null}
          <View
            style={[
              styles.composer,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Joindre un fichier"
              disabled={sending}
              onPress={() => void pickAttachment()}
              style={({ pressed }) => [styles.attachButton, pressed && { opacity: 0.7 }]}
            >
              <Feather name="paperclip" size={18} color={colors.mutedForeground} />
            </Pressable>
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
              disabled={(!draft.trim() && !attachment) || sending}
              onPress={() => void submit()}
              style={({ pressed }) => [
                styles.sendButton,
                { backgroundColor: colors.accentForeground },
                ((!draft.trim() && !attachment) || sending) && styles.sendDisabled,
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
  messageContent: { gap: 8, minWidth: 0 },
  messageText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, flexShrink: 1 },
  attachmentLoading: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingVertical: 8 },
  attachmentLabel: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 11, lineHeight: 16 },
  attachmentImage: { borderRadius: 12, height: 180, maxWidth: 240, width: '100%' },
  attachmentLink: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 8, maxWidth: 240, paddingHorizontal: 10, paddingVertical: 9 },
  selectedAttachment: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 8, marginBottom: 8, paddingHorizontal: 10, paddingVertical: 8 },
  selectedAttachmentCopy: { flex: 1, minWidth: 0 },
  attachmentSize: { fontFamily: 'Inter_400Regular', fontSize: 10, marginTop: 2 },
  removeAttachment: { alignItems: 'center', height: 32, justifyContent: 'center', width: 32 },
  attachButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 36 },
  messageTime: { alignSelf: 'flex-end', fontFamily: 'Inter_400Regular', fontSize: 9, marginTop: 5 },
  composerWrap: { borderTopWidth: 1, gap: 6, paddingHorizontal: 13, paddingTop: 10 },
  composer: { alignItems: 'flex-end', borderRadius: 22, borderWidth: 1, flexDirection: 'row', gap: 8, padding: 6 },
  composerInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, maxHeight: 112, minHeight: 40, paddingHorizontal: 10, paddingTop: 10 },
  sendButton: { alignItems: 'center', borderRadius: 17, height: 36, justifyContent: 'center', width: 36 },
  sendDisabled: { opacity: 0.45 },
  sendError: { fontFamily: 'Inter_500Medium', fontSize: 11, paddingHorizontal: 5 },
});
