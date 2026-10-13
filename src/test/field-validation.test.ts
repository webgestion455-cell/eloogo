import { describe, expect, it } from "vitest";
import { validateFieldValue } from "@/modules/field-validation";

describe("validateFieldValue", () => {
  it("rejects grades outside the 0–20 range", () => {
    const field = { type: "number" as const, label: "Note /20", min: 0, max: 20, step: 0.25 };
    expect(validateFieldValue(field, "-1")).toContain("supérieur ou égal");
    expect(validateFieldValue(field, "21")).toContain("inférieur ou égal");
    expect(validateFieldValue(field, "15")).toBeNull();
    expect(validateFieldValue(field, "15.1")).toContain("pas de 0.25");
  });

  it("prevents negative stock and invalid room counts", () => {
    expect(validateFieldValue({ type: "number", label: "Stock", min: 0, step: 1 }, "-3")).toContain("supérieur ou égal");
    expect(validateFieldValue({ type: "number", label: "Nuits", min: 1, max: 365, step: 1 }, "0")).toContain("supérieur ou égal");
    expect(validateFieldValue({ type: "number", label: "Stock", min: 0, step: 1 }, "1.5")).toContain("pas de 1");
  });

  it("rejects project progress above 100 percent", () => {
    expect(validateFieldValue({ type: "number", label: "Avancement %", min: 0, max: 100, step: 1 }, "120")).toContain("inférieur ou égal");
  });

  it("validates email addresses and permits optional empty values", () => {
    expect(validateFieldValue({ type: "email", label: "Email" }, "invalid")).toContain("adresse e-mail valide");
    expect(validateFieldValue({ type: "email", label: "Email" }, "")).toBeNull();
  });
});
