export type PreparedVideoInfo = { width: number; height: number; duration: number; converted: boolean };

const MAX_DURATION_SECONDS = 600;
const MAX_SOURCE_BYTES = 256 * 1024 * 1024;

function safeInputExtension(file: File): string {
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
  return ["mp4", "mov", "webm", "m4v", "3gp", "mkv"].includes(ext) ? ext : "";
}

/**
 * Validate video metadata with the browser's native decoder.
 * Uploading and public playback must never depend on a third-party CDN,
 * a cross-origin Web Worker, or an FFmpeg/WASM download.
 *
 * This deliberately preserves the original bytes. A source video is not
 * falsely labelled as H.264/MP4 when no real transcode has happened.
 */
export async function prepareVideoForElooGo(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<{ file: File; info: PreparedVideoInfo }> {
  if (file.size < 1) throw new Error("Le fichier vidéo est vide.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("La vidéo source dépasse 256 Mo. Choisissez un fichier plus léger.");
  if (!safeInputExtension(file)) throw new Error("Format vidéo non pris en charge. Utilisez MP4, MOV ou WebM.");

  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    throw new Error("La vérification vidéo nécessite un navigateur récent.");
  }

  onProgress?.(0.1);
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;
  video.src = objectUrl;

  try {
    const metadata = await new Promise<{ width: number; height: number; duration: number }>((resolve, reject) => {
      const cleanup = () => {
        video.removeEventListener("loadedmetadata", onLoaded);
        video.removeEventListener("error", onError);
      };
      const onLoaded = () => {
        cleanup();
        resolve({ width: video.videoWidth, height: video.videoHeight, duration: video.duration });
      };
      const onError = () => {
        cleanup();
        reject(new Error("Ce téléphone ne parvient pas à décoder cette vidéo. Réexportez-la en MP4 H.264/AAC puis réessayez."));
      };
      video.addEventListener("loadedmetadata", onLoaded, { once: true });
      video.addEventListener("error", onError, { once: true });
      video.load();
    });

    if (!metadata.width || !metadata.height || !Number.isFinite(metadata.duration) || metadata.duration <= 0) {
      throw new Error("Impossible de lire les dimensions ou la durée de cette vidéo.");
    }
    if (metadata.duration > MAX_DURATION_SECONDS) {
      throw new Error("La durée maximale acceptée est de 10 minutes.");
    }
    onProgress?.(1);
    return { file, info: { ...metadata, converted: false } };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
