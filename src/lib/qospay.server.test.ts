import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverQosPayOperators, getQosPayTransactionStatus, qospayAuthFailureCode, qospayProviderFailureCode, requestQosPayCollection } from "./qospay.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function auth() {
  return { success: true, responseCode: "00", token: { token: "access-token" } };
}

describe("QOSPAY API client", () => {
  it("classifies the provider's exact authentication rejection without exposing credentials", () => {
    expect(qospayAuthFailureCode(401, "401", "Invalid API KEY information")).toBe("qospay_auth_401_invalid_api_key");
    expect(qospayAuthFailureCode(401, "401", "Invalid login information")).toBe("qospay_auth_401_invalid_secret");
    expect(qospayAuthFailureCode(403, "403", "Your account is locked due to multiple failed login attempts")).toBe("qospay_auth_403_account_locked");
    expect(qospayAuthFailureCode(403, "403", "IP address not allowed")).toBe("qospay_auth_403_ip_not_allowed");
  });

  it("classifies collection failures into actionable merchant diagnostics", () => {
    expect(qospayProviderFailureCode(400, "400", "No active providers found for merchant")).toBe("qospay_route_not_configured");
    expect(qospayProviderFailureCode(403, "403", "IP address not allowed")).toBe("qospay_ip_not_allowed");
    expect(qospayProviderFailureCode(400, "400", "No dedicated wallet is configured for this provider and currency")).toBe("qospay_wallet_not_configured");
    expect(qospayProviderFailureCode(400, "400", "Insufficient funds in merchant wallet")).toBe("qospay_insufficient_merchant_balance");
  });

  it("authenticates and discovers collection operators dynamically", async () => {
    vi.stubEnv("QOSPAY_CLIENT_KEY", "merchant-key");
    vi.stubEnv("QOSPAY_CLIENT_SECRET", "merchant-secret");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(auth()))
      .mockResolvedValueOnce(response({
        success: true, responseCode: "00",
        data: [{ countryCode: "BJ", name: "Benin", providerServiceType: "Collection", currencies: ["XOF"], operators: [{ operatorId: "MTN_BJ", description: "MTN Mobile Money" }] }],
      }));
    vi.stubGlobal("fetch", fetchMock);

    const countries = await discoverQosPayOperators();

    expect(countries[0]?.countryCode).toBe("BJ");
    expect(countries[0]?.operators[0]?.operatorId).toBe("MTN_BJ");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toContain("/api/v1/payment/operators/list");
  });

  it("submits a collection with the selected operator and explicit currency", async () => {
    vi.stubEnv("QOSPAY_CLIENT_KEY", "merchant-key");
    vi.stubEnv("QOSPAY_CLIENT_SECRET", "merchant-secret");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(auth()))
      .mockResolvedValueOnce(response({
        success: true, responseCode: "00",
        data: { code: "201", userMessage: "Payment request submitted successfully", continuationUrl: null, responseData: { bank_name: "Test Bank" } },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestQosPayCollection({
      amount: 2500, transRef: "ELG-12345678-1234-1234-1234-123456789012",
      msisdn: "22997000000", operatorId: "MTN_BJ", countryCode: "BJ", currencyCode: "XOF",
    });

    expect(result.code).toBe("201");
    const body = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(body).toMatchObject({ amount: "2500.00", countryCode: "BJ", operatorId: "MTN_BJ", currencyCode: "XOF", msisdn: "22997000000" });
  });

  it("looks up the final status using the merchant transaction reference", async () => {
    vi.stubEnv("QOSPAY_CLIENT_KEY", "merchant-key");
    vi.stubEnv("QOSPAY_CLIENT_SECRET", "merchant-secret");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(auth()))
      .mockResolvedValueOnce(response({
        success: true, responseCode: "00",
        data: { status: "SUCCESSFUL", transRef: "ELG-12345678-1234-1234-1234-123456789012", requestedAmount: "2500.00" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const status = await getQosPayTransactionStatus("ELG-12345678-1234-1234-1234-123456789012");

    expect(status.status).toBe("SUCCESSFUL");
    expect(fetchMock.mock.calls[1]?.[0]).toContain("/api/v1/transactions/status/ELG-12345678-1234-1234-1234-123456789012");
  });
});
