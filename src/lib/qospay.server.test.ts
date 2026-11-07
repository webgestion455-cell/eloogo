import { describe, expect, it } from "vitest";
import { createQosPayTransactionReference, qosPayCollectionGroups, type QosOperatorGroup } from "./qospay.server";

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

  it("excludes other countries, payout-only/bill-payment groups and unsupported currencies", () => {
    expect(qosPayCollectionGroups(groups, "CI").map((group) => group.operators[0]?.operatorId)).toEqual([]);
    expect(qosPayCollectionGroups(groups, "Togo")).toEqual([]);
    expect(qosPayCollectionGroups(groups)).toEqual([]);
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
