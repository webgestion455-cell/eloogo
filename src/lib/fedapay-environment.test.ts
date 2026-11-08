import { describe, expect, it } from "vitest";
import { FEDAPAY_LIVE_API, FEDAPAY_SANDBOX_API, isFedaPayLiveConfiguration, resolveFedaPayBase } from "./fedapay-environment";

describe("FedaPay environment resolution", () => {
  it("uses the key prefix over a stale explicit mode", () => {
    expect(resolveFedaPayBase("live", "sk_test_example")).toBe(FEDAPAY_SANDBOX_API);
    expect(resolveFedaPayBase("sandbox", "sk_live_example")).toBe(FEDAPAY_LIVE_API);
  });

  it("infers the live endpoint when the mode is missing or blank and the key is live", () => {
    expect(resolveFedaPayBase(undefined, "sk_live_example")).toBe(FEDAPAY_LIVE_API);
    expect(resolveFedaPayBase("  ", "sk_live_example")).toBe(FEDAPAY_LIVE_API);
  });

  it("defaults unknown modes to sandbox unless the key identifies a live account", () => {
    expect(resolveFedaPayBase(undefined, "sk_test_example")).toBe(FEDAPAY_SANDBOX_API);
    expect(resolveFedaPayBase("unknown", "sk_test_example")).toBe(FEDAPAY_SANDBOX_API);
  });

  it("recognizes live configuration consistently and trims the stored key", () => {
    expect(isFedaPayLiveConfiguration("sandbox", "  sk_live_example  ")).toBe(true);
    expect(isFedaPayLiveConfiguration("live", "sk_test_example")).toBe(false);
    expect(isFedaPayLiveConfiguration(" PRODUCTION ", "legacy-key")).toBe(true);
    expect(isFedaPayLiveConfiguration("prod", "legacy-key")).toBe(true);
    expect(isFedaPayLiveConfiguration("sandbox", "legacy-key")).toBe(false);
  });
});
