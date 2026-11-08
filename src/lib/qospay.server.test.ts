import { describe, expect, it } from "vitest";
import { createQosPayTransactionReference, getQosPayFailureMessage, normalizeQosPayTransactionStatus, normalizeQosPayMsisdn, qosPayCollectionGroups, getQosPayContinuationUrl, isQosPayLiveEnabled, assertQosPayLiveCollectionEnabled, type QosOperatorGroup } from "./qospay.server";

const groups: QosOperatorGroup[] = [
  {
    countryCode: "229",
    name: "Benin",
    providerServiceType: "CollectionAndFundsTransfer",
    currencies: ["XOF"],
    operators: [{ operatorId: "MTN_BJ", description: "MTN MoMo" }],
  },
  {
    countryCode: "225",
    name: "Côte d'Ivoire",
    providerServiceType: "CollectionAndFundsTransfer",
    currencies: ["XOF"],
    operators: [{ operatorId: "MTN_CI", description: "MTN CI" }],
  },
  {
    countryCode: "BENIN",
    name: "Bénin",
    providerServiceType: "Collection - Funds Transfer",
    currencies: ["xof"],
    operators: [{ operatorId: "MOOV_BJ", description: "Moov Money" }],
  },
  {
    countryCode: "229",
    name: "Benin",
    providerServiceType: "BillsPayment",
    currencies: ["XOF"],
    operators: [{ operatorId: "ELECTRICITY" }],
  },
  {
    countryCode: "229",
    name: "Benin",
    providerServiceType: "Collection",
    currencies: ["NGN"],
    operators: [{ operatorId: "OTHER" }],
  },
];

describe("QOSPAY collection operator filtering", () => {
  it("keeps only Benin XOF collection routes and normalizes currency ordering", () => {
    const result = qosPayCollectionGroups(groups, "BJ");
    expect(result.map((group) => group.operators[0]?.operatorId)).toEqual(["MTN_BJ", "MOOV_BJ"]);
    expect(result.every((group) => group.currencies[0] === "XOF")).toBe(true);
  });

  it("accepts the provider's numeric dial code and country name", () => {
    expect(qosPayCollectionGroups(groups, "229").map((group) => group.operators[0]?.operatorId)).toEqual(["MTN_BJ", "MOOV_BJ"]);
    expect(qosPayCollectionGroups(groups, "Bénin").map((group) => group.operators[0]?.operatorId)).toEqual(["MTN_BJ", "MOOV_BJ"]);
  });

  it("filters to the requested country and excludes payout-only/bill-payment groups and unsupported currencies", () => {
    expect(qosPayCollectionGroups(groups, "BJ").flatMap((group) => group.operators.map((operator) => operator.operatorId))).toEqual(["MTN_BJ", "MOOV_BJ"]);
    expect(qosPayCollectionGroups(groups, "CI").flatMap((group) => group.operators.map((operator) => operator.operatorId))).toEqual(["MTN_CI"]);
    expect(qosPayCollectionGroups(groups, "Togo")).toEqual([]);
    expect(qosPayCollectionGroups(groups)).toEqual([]);
  });
});

describe("QOSPAY continuation URLs", () => {
  it("accepts only HTTPS Qosic continuation hosts", () => {
    expect(getQosPayContinuationUrl({ continuationUrl: "https://b-card.qosic.net/checkout/abc" }))
      .toBe("https://b-card.qosic.net/checkout/abc");
    expect(getQosPayContinuationUrl({ continuationUrl: "http://b-card.qosic.net/checkout/abc" })).toBeNull();
    expect(getQosPayContinuationUrl({ continuationUrl: "https://evil.example/checkout" })).toBeNull();
  });
});

describe("QOSPAY transaction references", () => {
  it("generates unique provider references within the 18-character limit", () => {
    const first = createQosPayTransactionReference();
    const second = createQosPayTransactionReference();
    expect(first).toMatch(/^ELG[0-9A-F]{15}$/);
    expect(first).toHaveLength(18);
    expect(second).not.toBe(first);
  });
});


describe("QOSPAY collection failure messages", () => {
  it("explains insufficient Mobile Money balance for MTN and Moov", () => {
    expect(getQosPayFailureMessage({ responseCode: "529", message: "TARGET_AUTHORIZATION_ERROR" }))
      .toMatch(/Solde insuffisant/);
    expect(getQosPayFailureMessage({ responseCode: "10", message: "INSUFFICIENT_FUND_ERROR" }))
      .toMatch(/Solde insuffisant/);
  });

  it("explains wrong-network and network-unavailable errors", () => {
    expect(getQosPayFailureMessage({ responseCode: "515" })).toMatch(/ne correspond pas à l'opérateur/);
    expect(getQosPayFailureMessage({ responseCode: "527" })).toMatch(/réseau de l'opérateur/);
  });

  it("never presents an unknown provider rejection as success", () => {
    expect(getQosPayFailureMessage({ responseCode: "400", message: "Invalid request" }))
      .toMatch(/refusé ou n'a pas pu traiter/);
  });

  it("keeps provider status-review instructions explicit", () => {
    expect(getQosPayFailureMessage({ responseCode: "33" }))
      .toMatch(/vérifier cette transaction/);
  });

  it("explains QOSPAY code 96 without claiming that a debit was confirmed", () => {
    expect(getQosPayFailureMessage({ responseCode: "96", message: "Could not complete your request at this time. Please try later" }))
      .toMatch(/ne relancez pas avant le contrôle de son statut/);
  });
});

describe("QOSPAY transaction finality", () => {
  it("accepts only an explicit successful provider status", () => {
    expect(normalizeQosPayTransactionStatus({ status: "SUCCESSFUL" })).toBe("SUCCESSFUL");
    expect(normalizeQosPayTransactionStatus({ status: "PENDING", responseCode: "00" })).toBe("PENDING");
  });

  it("keeps unknown or review statuses out of both paid and failed states", () => {
    expect(normalizeQosPayTransactionStatus({ status: "UNKNOWN" })).toBe("REVIEW_REQUIRED");
    expect(normalizeQosPayTransactionStatus({ status: "IN_REVIEW", responseCode: "33" })).toBe("REVIEW_REQUIRED");
    expect(normalizeQosPayTransactionStatus({ responseCode: "00" })).toBe("REVIEW_REQUIRED");
  });

  it("never settles a QOSPAY test reference as a live payment", () => {
    expect(normalizeQosPayTransactionStatus({ status: "SUCCESSFUL", providerReference: "ELG123_TEST" })).toBe("REVIEW_REQUIRED");
    expect(normalizeQosPayTransactionStatus({ status: "SUCCESSFUL", testMode: true })).toBe("REVIEW_REQUIRED");
  });

  it("recognizes only documented terminal failures as failed", () => {
    expect(normalizeQosPayTransactionStatus({ status: "CANCELLED" })).toBe("FAILED");
    expect(normalizeQosPayTransactionStatus({ status: "FAILED" })).toBe("FAILED");
    expect(normalizeQosPayTransactionStatus({ responseCode: "529" })).toBe("FAILED");
  });
});

describe("QOSPAY API endpoint validation", () => {
  it("uses the configured HTTPS Qosic Merchant API endpoint", async () => {
    const previous = process.env["QOSPAY_API_BASE_URL"];
    process.env["QOSPAY_API_BASE_URL"] = "https://api.qosgateway.qosic.net/qospay/";
    try {
      const { getQosPayApiBaseUrl } = await import("./qospay.server");
      expect(getQosPayApiBaseUrl()).toBe("https://api.qosgateway.qosic.net/qospay");
    } finally {
      if (previous === undefined) delete process.env["QOSPAY_API_BASE_URL"];
      else process.env["QOSPAY_API_BASE_URL"] = previous;
    }
  });

  it("rejects insecure or non-Qosic API endpoints", async () => {
    const previous = process.env["QOSPAY_API_BASE_URL"];
    process.env["QOSPAY_API_BASE_URL"] = "http://attacker.example/api";
    try {
      const { getQosPayApiBaseUrl } = await import("./qospay.server");
      expect(() => getQosPayApiBaseUrl()).toThrow(/HTTPS autorisé/);
    } finally {
      if (previous === undefined) delete process.env["QOSPAY_API_BASE_URL"];
      else process.env["QOSPAY_API_BASE_URL"] = previous;
    }
  });
});

describe("QOSPAY MSISDN normalization", () => {
  it("adds the Benin country calling code to a national mobile number", () => {
    expect(normalizeQosPayMsisdn("01 23 45 67 89", "BJ")).toBe("2290123456789");
  });

  it("keeps an already international number and strips international access prefix", () => {
    expect(normalizeQosPayMsisdn("+229 01 23 45 67 89", "BJ")).toBe("2290123456789");
    expect(normalizeQosPayMsisdn("00229 01 23 45 67 89", "BJ")).toBe("2290123456789");
  });

  it("rejects unsupported country codes and malformed numbers", () => {
    expect(() => normalizeQosPayMsisdn("12345", "BJ")).toThrow();
    expect(() => normalizeQosPayMsisdn("0123456789", "XX")).toThrow();
  });
});


describe("QOSPAY live collection gate", () => {
  it("fails closed when the environment is absent or not live", () => {
    const previousEnv = process.env["QOSPAY_ENV"];
    const previousConfirmed = process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"];
    delete process.env["QOSPAY_ENV"];
    process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"] = "true";
    expect(isQosPayLiveEnabled()).toBe(false);
    expect(() => assertQosPayLiveCollectionEnabled()).toThrow(/confirmation/);
    process.env["QOSPAY_ENV"] = "test";
    expect(isQosPayLiveEnabled()).toBe(false);
    expect(() => assertQosPayLiveCollectionEnabled()).toThrow(/confirmation/);
    if (previousEnv === undefined) delete process.env["QOSPAY_ENV"]; else process.env["QOSPAY_ENV"] = previousEnv;
    if (previousConfirmed === undefined) delete process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"]; else process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"] = previousConfirmed;
  });

  it("requires explicit confirmation of live credentials in addition to QOSPAY_ENV=live", () => {
    const previousEnv = process.env["QOSPAY_ENV"];
    const previousConfirmed = process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"];
    process.env["QOSPAY_ENV"] = "live";
    delete process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"];
    expect(isQosPayLiveEnabled()).toBe(false);
    expect(() => assertQosPayLiveCollectionEnabled()).toThrow(/confirmation/);
    process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"] = "true";
    expect(isQosPayLiveEnabled()).toBe(true);
    expect(() => assertQosPayLiveCollectionEnabled()).not.toThrow();
    if (previousEnv === undefined) delete process.env["QOSPAY_ENV"]; else process.env["QOSPAY_ENV"] = previousEnv;
    if (previousConfirmed === undefined) delete process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"]; else process.env["QOSPAY_LIVE_CREDENTIALS_CONFIRMED"] = previousConfirmed;
  });
});
