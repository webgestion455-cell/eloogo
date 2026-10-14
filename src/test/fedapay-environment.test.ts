import { describe, expect, it } from "vitest";
import { FEDAPAY_LIVE_API, FEDAPAY_SANDBOX_API, resolveFedaPayBase } from "@/lib/fedapay-environment";

describe("FedaPay environment selection", () => {
  it("uses the key prefix over a stale configured mode", () => {
    expect(resolveFedaPayBase("live", "sk_sandbox_example")).toBe(FEDAPAY_SANDBOX_API);
    expect(resolveFedaPayBase("sandbox", "sk_live_example")).toBe(FEDAPAY_LIVE_API);
  });
  it("accepts common explicit mode aliases for legacy keys", () => {
    expect(resolveFedaPayBase("production", "legacy-live-key")).toBe(FEDAPAY_LIVE_API);
    expect(resolveFedaPayBase("test", "legacy-test-key")).toBe(FEDAPAY_SANDBOX_API);
  });
  it("fails safely to sandbox for unrecognized key formats", () => {
    expect(resolveFedaPayBase(undefined, "legacy-key")).toBe(FEDAPAY_SANDBOX_API);
  });
});
