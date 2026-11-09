import { requireSupabase } from '@/src/lib/supabase';

export type MessageMedia = {
  path: string;
  token: string;
  mimeType: string;
  fileName: string;
};

export const MESSAGE_MEDIA_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/rtf',
  'application/zip',
  'application/json',
] as const;

export function inferMessageMediaType(fileName: string, mimeType?: string | null) {
  if (mimeType && (MESSAGE_MEDIA_TYPES as readonly string[]).includes(mimeType)) {
    return mimeType;
  }
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  const byExtension: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
    gif: 'image/gif', avif: 'image/avif', mp3: 'audio/mpeg', m4a: 'audio/mp4',
    aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm',
    pdf: 'application/pdf', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain', csv: 'text/csv', rtf: 'application/rtf',
    zip: 'application/zip', json: 'application/json',
  };
  return byExtension[extension] ?? '';
}

export async function createMobileMessageMediaUpload(input: {
  tenantId: string;
  conversationId: string;
  mimeType: string;
  fileName: string;
  size: number;
}): Promise<MessageMedia> {
  const { data, error } = await requireSupabase().functions.invoke(
    'mobile-message-media',
    { body: { action: 'create-upload', ...input } },
  );
  if (error || !data?.path || !data?.token) {
    throw new Error("Impossible de préparer l'envoi de la pièce jointe.");
  }
  return data as MessageMedia;
}

export async function uploadMobileMessageMedia(input: {
  uri: string;
  media: MessageMedia;
}) {
  const response = await fetch(input.uri);
  if (!response.ok) throw new Error("Impossible de lire le fichier sélectionné.");
  const blob = await response.blob();
  if (!blob.size || blob.size > 5 * 1024 * 1024) {
    throw new Error("La pièce jointe doit peser au maximum 5 Mo.");
  }
  const { error } = await requireSupabase()
    .storage.from('media')
    .uploadToSignedUrl(input.media.path, input.media.token, blob, {
      contentType: input.media.mimeType,
      upsert: false,
    });
  if (error) throw new Error("Échec de l'envoi de la pièce jointe. Réessayez.");
}

export async function getMobileMessageMediaUrl(input: {
  tenantId: string;
  conversationId: string;
  path: string;
}) {
  const { data, error } = await requireSupabase().functions.invoke(
    'mobile-message-media',
    { body: { action: 'get-url', ...input } },
  );
  if (error || !data?.url) throw new Error('Pièce jointe indisponible.');
  return data as { url: string };
}
