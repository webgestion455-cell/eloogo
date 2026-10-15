import { describe, expect, it } from "vitest";
import { buildSectorStructuredData, serializeStructuredData } from "./seo-schema";

describe("structured data serialization", () => {
  it("prevents tenant-controlled text from closing the JSON-LD script element", () => {
    const payload = buildSectorStructuredData({
      sector: "commerce",
      name: "</script><script>alert(1)</script>",
      address: "<img src=x onerror=alert(1)>",
    });
    const serialized = serializeStructuredData(payload);
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).not.toContain("&");
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it("keeps normal structured data valid JSON", () => {
    const payload = buildSectorStructuredData({ sector: "restaurant", name: "Café de l'Étoile" });
    expect(JSON.parse(serializeStructuredData(payload))).toEqual(payload);
  });
});
