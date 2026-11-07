import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyFedaPayApiKey } from "./fedapay-health.server";

afterEach(() => { vi.unstubAllGlobals(); });

describe("FedaPay API credential check", () => {
  it("uses the key's environment and authenticates with a server-side bearer header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ accounts: [{ id: 12, country: "BJ" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await verifyFedaPayApiKey("sk_live_test", "test");
    expect(result.accountCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith("https://api.fedapay.com/v1/accounts", expect.objectContaining({
      method: "GET",
      headers: expect.objectContaining({ Authorization: "Bearer sk_live_test" }),
    }));
  });

  it("rejects invalid credentials without exposing provider response details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("secret response", { status: 401 })));
    await expect(verifyFedaPayApiKey("bad-key", "test")).rejects.toThrow("fedapay_invalid_credentials");
  });

  it("rejects malformed successful responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 })));
    await expect(verifyFedaPayApiKey("key", "test")).rejects.toThrow("fedapay_invalid_api_response");
  });
});
