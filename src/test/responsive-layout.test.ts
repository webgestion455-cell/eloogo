import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("global responsive layout safeguards", () => {
  const css = readFileSync("src/styles.css", "utf8");

  it("prevents intrinsic content from widening the document viewport", () => {
    expect(css).toContain("overflow-x: clip");
    expect(css).toContain("min-width: 0");
    expect(css).toContain("overflow-wrap: anywhere");
  });

  it("keeps mobile controls and dialogs within the visible viewport", () => {
    expect(css).toContain("max-width: calc(100vw - 1rem)");
    expect(css).toContain("max-height: calc(100dvh - 1rem");
    expect(css).toContain("env(safe-area-inset-bottom)");
  });

  it("respects reduced-motion accessibility preferences", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("transition-duration: 0.01ms");
  });
});
