import { describe, expect, it } from "vitest";
import { safeExternalUrl } from "./safe-external-url";

describe("safeExternalUrl", () => {
  it("allows HTTPS and normalizes bare hostnames", () => {
    expect(safeExternalUrl("https://instagram.com/example")).toBe("https://instagram.com/example");
    expect(safeExternalUrl("instagram.com/example")).toBe("https://instagram.com/example");
  });

  it("allows HTTP URLs without allowing non-web schemes", () => {
    expect(safeExternalUrl("http://example.com/path")).toBe("http://example.com/path");
    expect(safeExternalUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeUndefined();
    expect(safeExternalUrl("vbscript:msgbox(1)")).toBeUndefined();
    expect(safeExternalUrl("file:///etc/passwd")).toBeUndefined();
    expect(safeExternalUrl("mailto:test@example.com")).toBeUndefined();
  });

  it("rejects malformed URLs, embedded credentials, control characters and non-strings", () => {
    expect(safeExternalUrl("https://")).toBeUndefined();
    expect(safeExternalUrl("https://user:password@example.com")).toBeUndefined();
    expect(safeExternalUrl("https://example.com/\n<script>")).toBeUndefined();
    expect(safeExternalUrl(null)).toBeUndefined();
    expect(safeExternalUrl({ toString: () => "https://example.com" })).toBeUndefined();
    expect(safeExternalUrl("x".repeat(2049))).toBeUndefined();
  });
});
