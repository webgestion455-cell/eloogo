const VIDEO_MIME_TYPES: Record<string, string> = {
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mkv: "video/x-matroska", avi: "video/x-msvideo", "3gp": "video/3gpp", "3g2": "video/3gpp2",
  mpeg: "video/mpeg", mpg: "video/mpeg", mpe: "video/mpeg", ts: "video/mp2t",
  mts: "video/mp2t", m2ts: "video/mp2t", ogv: "video/ogg", ogg: "video/ogg",
  wmv: "video/x-ms-wmv", flv: "video/x-flv", vob: "video/dvd",
};

const VIDEO_EXTENSIONS_BY_MIME: Record<string, string> = {
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
  "video/x-matroska": "mkv", "video/x-msvideo": "avi", "video/3gpp": "3gp",
  "video/3gpp2": "3g2", "video/mpeg": "mpeg", "video/mp2t": "ts",
  "video/ogg": "ogv", "video/x-ms-wmv": "wmv", "video/x-flv": "flv",
  "video/dvd": "vob",
};

export function videoMimeTypeForFile(fileName: string, fallback = "application/octet-stream"): string {
  const extension = fileName.split("?")[0].split("#")[0].split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_MIME_TYPES[extension] ?? fallback;
}

export function videoExtensionForFile(fileName: string, mimeType = ""): string | undefined {
  const extension = fileName.split("?")[0].split("#")[0].split(".").pop()?.toLowerCase() ?? "";
  if (VIDEO_MIME_TYPES[extension]) return extension;
  const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();
  return VIDEO_EXTENSIONS_BY_MIME[normalizedMime];
}

export function isVideoFileName(fileName: string): boolean {
  return videoExtensionForFile(fileName) !== undefined;
}
