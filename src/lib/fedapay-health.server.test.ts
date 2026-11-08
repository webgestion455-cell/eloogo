import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyFedaPayApiKey } from "./fedapay-health.server";

afterEach(() => { vi.unstubAllGlobals(); });

describe("FedaPay API credential check", () => {
  it("uses the key's environment and authenticates with the documented read-only account settings endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, settings: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await verifyFedaPayApiKey("sk_live_test", "test");
    expect(result).toEqual({ authenticated: true, resource: "account_settings", sampleCount: 0 });
    expect(fetchMock).toHaveBeenCalledWith("https://api.fedapay.com/v1/account_settings", expect.objectContaining({
      method: "GET", headers: expect.objectContaining({ Authorization: "Bearer sk_live_test" }),
    }));
  });

  it("rejects invalid credentials without exposing provider response details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("secret response", { status: 401 })));
    await expect(verifyFedaPayApiKey("bad-key", "test")).rejects.toThrow("fedapay_invalid_credentials");
  });

  it("captures only a safe provider error code for HTTP 400 diagnostics", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      code: "invalid_request", message: "Customer phone +22900000000 and private transaction details",
    }), { status: 400 })));
    await expect(verifyFedaPayApiKey("key", "live")).rejects.toThrow("fedapay_api_unavailable_http_400_invalid_request");
  });

  it("does not expose raw provider response messages", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: "private customer data must never be exposed",
    }), { status: 400 })));
    await expect(verifyFedaPayApiKey("key", "live")).rejects.not.toThrow("private customer data");
  });

  it("rejects malformed successful responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 })));
    await expect(verifyFedaPayApiKey("key", "test")).rejects.toThrow("fedapay_invalid_api_response");
  });

  it("does not treat a provider-level unsuccessful payload as authenticated", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false, settings: [] }), { status: 200 })));
    await expect(verifyFedaPayApiKey("key", "test")).rejects.toThrow("fedapay_invalid_api_response");
  });
});
