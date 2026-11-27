import { describe, expect, it } from "vitest";
import { isVideoFileName, videoExtensionForFile, videoMimeTypeForFile } from "./video-mime";

describe("video MIME handling", () => {
  it("maps source extensions to browser-readable media types", () => {
    expect(videoMimeTypeForFile("clip.mp4")).toBe("video/mp4");
    expect(videoMimeTypeForFile("clip.MOV")).toBe("video/quicktime");
    expect(videoMimeTypeForFile("clip.mkv")).toBe("video/x-matroska");
    expect(videoMimeTypeForFile("clip.webm")).toBe("video/webm");
  });

  it("recognizes mobile files whose browser MIME type is missing", () => {
    expect(videoExtensionForFile("VID_001", "video/mp4")).toBe("mp4");
    expect(videoMimeTypeForFile("VID_001.mp4", "application/octet-stream")).toBe("video/mp4");
    expect(isVideoFileName("clip.3gp")).toBe(true);
    expect(isVideoFileName("photo.jpg")).toBe(false);
  });

  it("does not invent a video MIME type for unknown extensions", () => {
    expect(videoMimeTypeForFile("document.bin")).toBe("application/octet-stream");
    expect(videoExtensionForFile("document.bin", "application/octet-stream")).toBeUndefined();
  });
});
