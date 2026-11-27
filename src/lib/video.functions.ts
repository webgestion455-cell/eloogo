export type PreparedVideoInfo = { width: number; height: number; duration: number; converted: boolean };

const MAX_SOURCE_BYTES = 256 * 1024 * 1024;

/**
 * Import validation must not depend on the codecs installed on the uploader's phone.
 * Browsers can reject valid source files (HEVC, MKV, AVI, 3GP, etc.) even though
 * the file itself is uploadable. Keep the original bytes and let the storage layer
 * preserve the actual format; never block import based on local playback support.
 * Playback compatibility requires a real transcoding pipeline and cannot be
 * guaranteed by inspecting a File in the browser.
 */
export async function prepareVideoForElooGo(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<{ file: File; info: PreparedVideoInfo }> {
  if (file.size < 1) throw new Error("Le fichier vidéo est vide.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("La vidéo source dépasse 256 Mo. Choisissez un fichier plus léger.");
  if (!file.type.startsWith("video/") && !/\\.(mp4|m4v|mov|webm|mkv|avi|3gp|3g2|mpeg|mpg|mpe|ts|mts|m2ts|ogv|ogg|wmv|flv|vob)$/i.test(file.name)) {
    throw new Error("Ce fichier n’est pas reconnu comme une vidéo.");
  }
  onProgress?.(1);
  return { file, info: { width: 0, height: 0, duration: 0, converted: false } };
}
