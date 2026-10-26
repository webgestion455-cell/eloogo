import { describe, expect, it } from "vitest";
import { SUPPORT_IMAGE_MAX_BYTES, validateSupportImage } from "@/components/support/support-attachments";

describe("support image attachment validation", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("accepts supported image type %s within the limit", (type) => {
    const file = new File(["image"], "capture", { type });
    expect(validateSupportImage(file)).toBeNull();
  });

  it("rejects SVG and other unsupported file types", () => {
    const file = new File(["<svg></svg>"], "capture.svg", { type: "image/svg+xml" });
    expect(validateSupportImage(file)).toBe("Choisissez une image JPG, PNG ou WebP.");
  });

  it("rejects empty files and images larger than 5 MB", () => {
    expect(validateSupportImage(new File([], "empty.png", { type: "image/png" }))).toBe("L’image doit peser 5 Mo maximum.");
    const oversized = new File([new Uint8Array(SUPPORT_IMAGE_MAX_BYTES + 1)], "large.png", { type: "image/png" });
    expect(validateSupportImage(oversized)).toBe("L’image doit peser 5 Mo maximum.");
  });
});
