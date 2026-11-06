import { describe, expect, it } from "vitest";
import { qosPayCollectionGroups, type QosOperatorGroup } from "./qospay.server";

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

describe("QOSPAY collection route selection", () => {
  it("keeps only collection routes for the tenant country and its currency", () => {
    expect(qosPayCollectionGroups(groups, "Bénin").map((group) => group.operators[0]?.operatorId)).toEqual(["MTN_BJ", "MOOV_BJ"]);
  });

  it("accepts provider country names and normalized collection service/currency labels", () => {
    expect(qosPayCollectionGroups(groups, "BJ").map((group) => group.operators[0]?.operatorId)).toEqual(["MTN_BJ", "MOOV_BJ"]);
  });

  it("accepts an ISO country code and excludes routes from other XOF countries", () => {
    expect(qosPayCollectionGroups(groups, "BJ").map((group) => group.countryCode)).toEqual(["229", "BENIN"]);
  });

  it("returns no route when the merchant has no collection route for that country", () => {
    expect(qosPayCollectionGroups(groups, "Togo")).toEqual([]);
  });
});
