import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("QOSPAY Merchant API conformance", () => {
  it("accepts provider-defined operator IDs and leaves nested provider codes for status reconciliation", async () => {
    vi.stubEnv("QOSPAY_CLIENT_KEY", "test-client");
    vi.stubEnv("QOSPAY_CLIENT_SECRET", "test-secret");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        responseCode: "00",
        token: { token: "test-token", tokenExpiry: new Date(Date.now() + 300_000).toISOString() },
      }))
      .mockResolvedValueOnce(jsonResponse({
        data: { code: "96", userMessage: "Provider invocation failed; reconcile status" },
        message: "Success",
        success: true,
        responseCode: "00",
      }));
    vi.stubGlobal("fetch", fetchMock);

    const api = await import("./qospay.server");
    const result = await api.requestQosPayCollection({
      amount: "2500.00",
      transRef: "ELOOGO_TEST_000001",
      msisdn: "2348012345678",
      operatorId: "SAYSWITCH",
      countryCode: "NG",
      currencyCode: "NGN",
    });

    expect(result.code).toBe("96");
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).operatorId).toBe("SAYSWITCH");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refreshes an expired bearer token once and retries the same authenticated request", async () => {
    vi.stubEnv("QOSPAY_CLIENT_KEY", "test-client");
    vi.stubEnv("QOSPAY_CLIENT_SECRET", "test-secret");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        responseCode: "00",
        token: { token: "expired-token", tokenExpiry: new Date(Date.now() + 300_000).toISOString() },
      }))
      .mockResolvedValueOnce(jsonResponse({ message: "Unauthorized", responseCode: "401" }, 401))
      .mockResolvedValueOnce(jsonResponse({
        responseCode: "00",
        token: { token: "fresh-token", tokenExpiry: new Date(Date.now() + 300_000).toISOString() },
      }))
      .mockResolvedValueOnce(jsonResponse({
        data: [{ countryCode: "BJ", name: "Benin", providerServiceType: "Collection", currencies: ["XOF"], operators: [] }],
        message: "Success",
        success: true,
        responseCode: "00",
      }));
    vi.stubGlobal("fetch", fetchMock);

    const api = await import("./qospay.server");
    const groups = await api.listQosPayOperators();

    expect(groups).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get("Authorization")).toBe("Bearer expired-token");
    expect(new Headers(fetchMock.mock.calls[3]?.[1]?.headers).get("Authorization")).toBe("Bearer fresh-token");
  });

  it("accepts a successful operator-list response without an optional success flag and normalizes nested groups", async () => {
    vi.stubEnv("QOSPAY_CLIENT_KEY", "test-client");
    vi.stubEnv("QOSPAY_CLIENT_SECRET", "test-secret");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        responseCode: "00",
        token: { token: "test-token", tokenExpiry: new Date(Date.now() + 300_000).toISOString() },
      }))
      .mockResolvedValueOnce(jsonResponse({ success: false, responseCode: "503", message: "Go-live activation pending" }, 503))
      .mockResolvedValueOnce(jsonResponse({
        responseCode: "00",
        data: { operators: [{
          countryCode: "229",
          name: "Benin",
          providerServiceType: "CollectionAndFundsTransfer",
          currencies: ["XOF"],
          operators: [{ operatorId: "MTN_BJ", description: "MTN MoMo" }],
        }] },
        message: "Success",
      }));
    vi.stubGlobal("fetch", fetchMock);

    const api = await import("./qospay.server");
    const groups = await api.listQosPayOperators();

    expect(groups).toHaveLength(1);
    expect(groups[0]?.operators[0]?.operatorId).toBe("MTN_BJ");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("uses requestedAmount, not amountPaid, when reconciling the merchant amount", async () => {
    const api = await import("./qospay.server");
    expect(api.getQosPayRequestedAmount({
      status: "SUCCESSFUL",
      requestedAmount: "2500.00",
      amountPaid: "2550.00",
      currencyCode: "NGN",
    })).toBe(2500);
  });
});
