import { describe, expect, it } from "vitest";
import { getFedaPayCountryMethods } from "./fedapay-methods";

describe("getFedaPayCountryMethods", () => {
  it("returns the supported Benin networks", () => {
    expect(getFedaPayCountryMethods("Bénin")?.networks).toEqual(["mtn", "moov", "celtiis", "coris", "bmo"]);
  });

  it("returns Free, Orange and Wave for Senegal", () => {
    expect(getFedaPayCountryMethods("Sénégal")?.networks).toEqual(["orange", "wave", "free"]);
  });

  it("returns Airtel for Niger and T-Money for Togo", () => {
    expect(getFedaPayCountryMethods("NE")?.networks).toEqual(["airtel"]);
    expect(getFedaPayCountryMethods("Togo")?.networks).toEqual(["moov", "togocel"]);
  });

  it("can infer a supported country from an international phone when country is absent", () => {
    expect(getFedaPayCountryMethods(null, "+22997000000")?.code).toBe("BJ");
  });

  it("does not advertise unsupported countries or currencies", () => {
    expect(getFedaPayCountryMethods("Ghana", "+233240000000")).toBeNull();
    expect(getFedaPayCountryMethods("Guinée", "+224620000000")).toBeNull();
  });
});
