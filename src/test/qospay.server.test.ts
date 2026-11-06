import { afterEach, describe, expect, it } from "vitest";
import {
  getQosPayApiBaseUrl,
  getQosPayTransactionStatus,
  requestQosPayCollection,
} from "@/lib/qospay.server";

const originalBase = process.env["QOSPAY_API_BASE_URL"];

afterEach(() => {
  if (originalBase === undefined) delete process.env["QOSPAY_API_BASE_URL"];
  else process.env["QOSPAY_API_BASE_URL"] = originalBase;
});

describe("QOSPAY server client", () => {
  it("uses the official QOSPAY API base URL by default", () => {
    delete process.env["QOSPAY_API_BASE_URL"];
    expect(getQosPayApiBaseUrl()).toBe("https://api.qosgateway.qosic.net/qospay");
  });

  it("normalizes a configured API base URL", () => {
    process.env["QOSPAY_API_BASE_URL"] = "https://api.example.test/qospay///";
    expect(getQosPayApiBaseUrl()).toBe("https://api.example.test/qospay");
  });

  it("rejects invalid transaction references before making a request", async () => {
    await expect(getQosPayTransactionStatus("../bad")).rejects.toThrow("Référence de transaction QOSPAY invalide.");
    await expect(requestQosPayCollection({
      amount: "100",
      transRef: "short",
      msisdn: "22997000000",
      operatorId: "TEST",
      countryCode: "229",
      currencyCode: "XOF",
    })).rejects.toThrow("Référence de transaction QOSPAY invalide.");
  });

  it("rejects malformed collection amounts before authentication", async () => {
    await expect(requestQosPayCollection({
      amount: "1,000 XOF",
      transRef: "ELOOGO-ORDER-1234",
      msisdn: "22997000000",
      operatorId: "TEST",
      countryCode: "229",
      currencyCode: "XOF",
    })).rejects.toThrow("Montant de transaction QOSPAY invalide.");
  });
});
