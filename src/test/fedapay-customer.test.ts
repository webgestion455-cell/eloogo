import { describe, expect, it } from "vitest";
import { resolveFedaPayCustomerPhone, resolveFedaPayPhone } from "@/lib/fedapay-customer";

describe("FedaPay customer phone formatting", () => {
  it("preserves an E.164 Benin number and returns the ISO country", () => {
    expect(resolveFedaPayPhone("+229 97 80 80 80", "Bénin")).toEqual({ number: "+22997808080", country: "bj" });
  });
  it("adds the country dial code to a national number", () => {
    expect(resolveFedaPayPhone("97 80 80 80", "Bénin")).toEqual({ number: "+22997808080", country: "bj" });
  });
  it("rejects missing or implausibly short phone numbers", () => {
    expect(resolveFedaPayPhone("", "Bénin")).toBeNull();
    expect(resolveFedaPayPhone("12345", "Bénin")).toBeNull();
  });
  it("rejects a phone number when neither the country nor an international dial code is known", () => {
    expect(resolveFedaPayPhone("123456789", "Unknown")).toBeNull();
  });
  it("does not pair an international phone with a conflicting tenant country", () => {
    expect(resolveFedaPayPhone("+12025550123", "Bénin")).toBeNull();
  });
  it("prefers the workspace contact and infers the country of an international fallback", () => {
    expect(resolveFedaPayCustomerPhone("+229 97 80 80 80", "Bénin", "+12025550123")).toEqual({ number: "+22997808080", country: "bj" });
    expect(resolveFedaPayCustomerPhone("", "Bénin", "+12025550123")).toEqual({ number: "+12025550123", country: "us" });
  });
});
