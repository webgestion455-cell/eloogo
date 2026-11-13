export type PreparedVideoInfo = { width: number; height: number; duration: number; converted: boolean };

const MAX_DIMENSION = 4096;
const MIN_DIMENSION = 360;
const MAX_DURATION_SECONDS = 600;
const MAX_FILE_BYTES = 48 * 1024 * 1024;
const MAX_SOURCE_BYTES = 256 * 1024 * 1024;

function readVideoMetadata(file: File): Promise<{ video: HTMLVideoElement; url: string; width: number; height: number; duration: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => resolve({ video, url, width: video.videoWidth, height: video.videoHeight, duration: video.duration });
    video.onerror = () => {
      URL.revokeObjectURL(url);
      const code = video.error?.code;
      const detail = code === 4
        ? "Le codec vidéo n’est pas pris en charge par ce navigateur."
        : code === 3
          ? "Le flux vidéo est endommagé ou son codec ne peut pas être décodé."
          : "Le navigateur n’arrive pas à décoder ce fichier.";
      reject(new Error(detail + " Pour une compatibilité mobile et réseaux sociaux, exportez en MP4 H.264 (AVC) avec audio AAC, ou WebM VP8/VP9. L’extension seule ne garantit pas la compatibilité."));
    };
    video.src = url;
  });
}

async function transcodeVideo(file: File, metadata: Awaited<ReturnType<typeof readVideoMetadata>>): Promise<File> {
  const { video, url, width, height, duration } = metadata;
  const capture = (video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream }).captureStream
    ?? (video as HTMLVideoElement & { mozCaptureStream?: () => MediaStream }).mozCaptureStream;
  if (!capture || typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    URL.revokeObjectURL(url);
    throw new Error("Cette vidéo dépasse la résolution autorisée. La conversion automatique n’est pas prise en charge par ce navigateur ; utilisez une vidéo de 4096 px maximum.");
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  const outputWidth = Math.max(2, Math.floor(width * scale / 2) * 2);
  const outputHeight = Math.max(2, Math.floor(height * scale / 2) * 2);
  const canvas = document.createElement("canvas");
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) { URL.revokeObjectURL(url); throw new Error("Conversion vidéo indisponible sur cet appareil."); }

  const videoStream = capture.call(video);
  const canvasStream = canvas.captureStream(30);
  const tracks = [...canvasStream.getVideoTracks(), ...videoStream.getAudioTracks()];
  const stream = new MediaStream(tracks);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
    ? "video/webm;codecs=vp8,opus"
    : MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "";
  if (!mimeType) {
    stream.getTracks().forEach((track) => track.stop());
    videoStream.getTracks().forEach((track) => track.stop());
    URL.revokeObjectURL(url);
    throw new Error("Ce navigateur ne propose pas d’encodeur vidéo compatible pour la conversion automatique.");
  }

  const targetBitrate = Math.max(350_000, Math.min(3_500_000, Math.floor((44 * 1024 * 1024 * 8) / Math.max(duration, 1) * 0.9)));
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: targetBitrate });
  const chunks: BlobPart[] = [];
  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => reject(new Error("La conversion vidéo a échoué. Réessayez avec un fichier plus court."));
    recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
  });

  let animation = 0;
  const playbackFinished = new Promise<void>((resolve, reject) => {
    video.onended = () => resolve();
    video.onerror = () => reject(new Error("Lecture vidéo interrompue pendant la conversion."));
  });
  try {
    recorder.start(1000);
    await video.play();
    const drawFrame = () => {
      if (!video.ended && !video.paused) {
        context.drawImage(video, 0, 0, outputWidth, outputHeight);
        animation = requestAnimationFrame(drawFrame);
      }
    };
    drawFrame();
    await playbackFinished;
    if (recorder.state !== "inactive") recorder.stop();
    const blob = await finished;
    if (!blob.size || blob.size > MAX_FILE_BYTES) throw new Error("La vidéo préparée dépasse encore 48 Mo. Réduisez sa durée ou sa qualité avant de réessayer.");
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + "-eloogo.webm", { type: "video/webm", lastModified: Date.now() });
  } finally {
    cancelAnimationFrame(animation);
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    videoStream.getTracks().forEach((track) => track.stop());
    video.pause();
    URL.revokeObjectURL(url);
  }
}

export async function prepareVideoForElooGo(file: File): Promise<{ file: File; info: PreparedVideoInfo }> {
  if (file.size < 1) throw new Error("Le fichier vidéo est vide.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("La vidéo source dépasse 256 Mo. Choisissez un fichier plus léger.");
  // Files that already fit the private Supabase bucket are uploaded byte-for-byte. Do not force the browser to decode them: many Android/iPhone cameras record HEVC/H.265, which browser video elements cannot decode even though Supabase can store the original container. Metadata is optional for this upload path.
  if (file.size <= MAX_FILE_BYTES) {
    return { file, info: { width: 0, height: 0, duration: 0, converted: false } };
  }
  const metadata = await readVideoMetadata(file);
  try {
    const { width, height, duration } = metadata;
    if (!width || !height || !Number.isFinite(duration)) throw new Error("Impossible de lire les dimensions ou la durée de cette vidéo.");
    if (Math.min(width, height) < MIN_DIMENSION) throw new Error("La vidéo doit mesurer au moins 360 px sur chacun de ses côtés.");
    if (duration > MAX_DURATION_SECONDS) throw new Error("La durée maximale acceptée est de 10 minutes.");
    if (Math.max(width, height) > MAX_DIMENSION || file.size > MAX_FILE_BYTES) {
      const converted = await transcodeVideo(file, metadata);
      const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
      return { file: converted, info: { width: Math.floor(width * scale), height: Math.floor(height * scale), duration, converted: true } };
    }
    return { file, info: { width, height, duration, converted: false } };
  } finally {
    if (Math.max(metadata.width, metadata.height) <= MAX_DIMENSION && file.size <= MAX_FILE_BYTES) URL.revokeObjectURL(metadata.url);
  }
}
