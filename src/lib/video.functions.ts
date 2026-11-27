export type PreparedVideoInfo = { width: number; height: number; duration: number; converted: boolean };

const MAX_DIMENSION = 1920;
const MIN_DIMENSION = 360;
const MAX_DURATION_SECONDS = 600;
const MAX_FILE_BYTES = 48 * 1024 * 1024;
const MAX_SOURCE_BYTES = 256 * 1024 * 1024;

type FfmpegApi = {
  loaded: boolean;
  load: (options: { coreURL: string; wasmURL: string; classWorkerURL: string }) => Promise<unknown>;
  writeFile: (path: string, data: Uint8Array) => Promise<unknown>;
  ffprobe: (args: string[]) => Promise<number>;
  exec: (args: string[]) => Promise<number>;
  readFile: (path: string) => Promise<Uint8Array | string>;
  deleteFile: (path: string) => Promise<unknown>;
  on: (event: "progress", callback: (event: { progress: number; time: number }) => void) => void;
  off: (event: "progress", callback: (event: { progress: number; time: number }) => void) => void;
};

let ffmpegPromise: Promise<FfmpegApi> | null = null;

async function toLocalBlobUrl(url: string, contentType: string): Promise<string> {
  const response = await fetch(url, { mode: "cors", credentials: "omit", cache: "force-cache" });
  if (!response.ok) throw new Error("Téléchargement du moteur vidéo impossible (" + response.status + ").");
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: contentType }));
}

async function getFfmpeg(): Promise<FfmpegApi> {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      if (typeof window === "undefined" || typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
        throw new Error("La préparation vidéo nécessite un navigateur récent compatible WebAssembly.");
      }
      const moduleUrl = "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js";
      const module = await import(/* @vite-ignore */ moduleUrl) as { FFmpeg?: new () => FfmpegApi };
      if (!module.FFmpeg) throw new Error("Le moteur de préparation vidéo n’a pas pu être chargé.");
      const ffmpeg = new module.FFmpeg();
      const coreBase = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
      let coreURL = "";
      let wasmURL = "";
      try {
        const classWorkerURL = await toLocalBlobUrl(
          "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/worker.js",
          "text/javascript",
        );
        [coreURL, wasmURL] = await Promise.all([
          toLocalBlobUrl(coreBase + "/ffmpeg-core.js", "text/javascript"),
          toLocalBlobUrl(coreBase + "/ffmpeg-core.wasm", "application/wasm"),
        ]);
        try {
          await ffmpeg.load({ coreURL, wasmURL, classWorkerURL });
        } finally {
          URL.revokeObjectURL(classWorkerURL);
        }
      } finally {
        if (coreURL) URL.revokeObjectURL(coreURL);
        if (wasmURL) URL.revokeObjectURL(wasmURL);
      }
      return ffmpeg;
    })().catch((error) => {
      ffmpegPromise = null;
      if (error instanceof Error && /fetch|network|load|worker|wasm/i.test(error.message)) {
        throw new Error("Impossible de charger le moteur vidéo. Vérifiez votre connexion Internet puis réessayez.");
      }
      throw error;
    });
  }
  return ffmpegPromise;
}

function safeInputExtension(file: File): string {
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
  return ["mp4", "mov", "webm", "m4v", "3gp", "mkv"].includes(ext) ? ext : "video";
}

async function readProbe(ffmpeg: FfmpegApi, inputPath: string, probePath: string): Promise<{ width: number; height: number; duration: number }> {
  const result = await ffmpeg.ffprobe([
    "-v", "error",
    "-show_entries", "format=duration:stream=codec_type,width,height",
    "-of", "json", inputPath,
    "-o", probePath,
  ]);
  if (result !== 0) throw new Error("Le fichier vidéo est endommagé ou son format n’est pas reconnu.");
  const raw = await ffmpeg.readFile(probePath);
  const parsed = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
  };
  const video = parsed.streams?.find((stream) => stream.codec_type === "video");
  const width = Number(video?.width || 0);
  const height = Number(video?.height || 0);
  const duration = Number(parsed.format?.duration || 0);
  if (!width || !height || !Number.isFinite(duration) || duration <= 0) {
    throw new Error("Impossible de lire les dimensions ou la durée de cette vidéo.");
  }
  if (Math.min(width, height) < MIN_DIMENSION) {
    throw new Error("La vidéo doit mesurer au moins 360 px sur chacun de ses côtés.");
  }
  if (duration > MAX_DURATION_SECONDS) {
    throw new Error("La durée maximale acceptée est de 10 minutes.");
  }
  return { width, height, duration };
}

/**
 * Always transcode with FFmpeg WASM. This deliberately avoids browser-native
 * decoding/encoding paths (HEVC support and MediaRecorder codecs vary widely
 * between Android browsers), and produces a constant-frame-rate H.264/AAC MP4
 * that can be previewed and accepted by Instagram and TikTok.
 */
export async function prepareVideoForElooGo(file: File, onProgress?: (progress: number) => void): Promise<{ file: File; info: PreparedVideoInfo }> {
  if (file.size < 1) throw new Error("Le fichier vidéo est vide.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("La vidéo source dépasse 256 Mo. Choisissez un fichier plus léger.");

  onProgress?.(0.02);
  const ffmpeg = await getFfmpeg();
  const progressHandler = ({ progress }: { progress: number }) => { if (Number.isFinite(progress)) onProgress?.(Math.max(0, Math.min(1, progress))); };
  ffmpeg.on("progress", progressHandler);
  const inputPath = "eloogo-input-" + crypto.randomUUID() + "." + safeInputExtension(file);
  const probePath = inputPath + ".json";
  const outputPath = "eloogo-output-" + crypto.randomUUID() + ".mp4";
  try {
    onProgress?.(0.04);
    await ffmpeg.writeFile(inputPath, new Uint8Array(await file.arrayBuffer()));
    onProgress?.(0.08);
    const info = await readProbe(ffmpeg, inputPath, probePath);

    const audioBitrate = 96_000;
    const availableBitsPerSecond = Math.floor((44 * 1024 * 1024 * 8) / Math.max(info.duration, 1)) - audioBitrate;
    const targetBitrate = Math.max(300_000, Math.min(5_000_000, availableBitsPerSecond));
    const encode = async (videoBitrate: number) => {
      try { await ffmpeg.deleteFile(outputPath); } catch { /* first attempt */ }
      const exitCode = await ffmpeg.exec([
        "-i", inputPath,
        "-map", "0:v:0",
        "-map", "0:a:0?",
        "-vf", "scale=w='min(1920,iw)':h=-2,fps=30",
        "-r", "30",
        "-fps_mode", "cfr",
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-profile:v", "baseline",
        "-level", "4.0",
        "-pix_fmt", "yuv420p",
        "-b:v", String(videoBitrate),
        "-maxrate", String(videoBitrate),
        "-bufsize", String(videoBitrate * 2),
        "-c:a", "aac",
        "-b:a", String(audioBitrate),
        "-ar", "44100",
        "-movflags", "+faststart",
        "-map_metadata", "-1",
        outputPath,
      ]);
      if (exitCode !== 0) throw new Error("La conversion H.264/AAC a échoué. Essayez une vidéo plus courte.");
      return await ffmpeg.readFile(outputPath);
    };

    let output = await encode(targetBitrate);
    onProgress?.(0.96);
    if (typeof output === "string") throw new Error("Le fichier vidéo converti est invalide.");
    if (output.byteLength > MAX_FILE_BYTES) {
      output = await encode(Math.max(220_000, Math.floor(targetBitrate * 0.72)));
    }
    if (typeof output === "string" || output.byteLength < 1024 || output.byteLength > MAX_FILE_BYTES) {
      throw new Error("La vidéo préparée dépasse 48 Mo. Réduisez sa durée puis réessayez.");
    }

    const prepared = new File([output], file.name.replace(/\.[^.]+$/, "") + "-eloogo.mp4", {
      type: "video/mp4",
      lastModified: Date.now(),
    });
    onProgress?.(1);
    return {
      file: prepared,
      info: {
        width: Math.round(info.width * Math.min(1, MAX_DIMENSION / Math.max(info.width, info.height))),
        height: Math.round(info.height * Math.min(1, MAX_DIMENSION / Math.max(info.width, info.height))),
        duration: info.duration,
        converted: true,
      },
    };
  } catch (error) {
    if (error instanceof Error && /out of memory|memory access|allocation/i.test(error.message)) {
      throw new Error("Cette vidéo est trop volumineuse pour être préparée sur ce téléphone. Essayez un fichier plus court ou moins lourd.");
    }
    throw error;
  } finally {
    ffmpeg.off("progress", progressHandler);
    for (const path of [inputPath, probePath, outputPath]) {
      try { await ffmpeg.deleteFile(path); } catch { /* already released */ }
    }
  }
}
