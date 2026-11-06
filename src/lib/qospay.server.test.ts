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

describe("QOSPAY diagnostic operator passthrough", () => {
  it("returns every provider group without country, service-type or currency filtering", () => {
    expect(qosPayCollectionGroups(groups, "Bénin")).toEqual(groups);
  });

  it("preserves all operator groups even when tenant country is unknown", () => {
    expect(qosPayCollectionGroups(groups, "Togo")).toEqual(groups);
    expect(qosPayCollectionGroups(groups)).toEqual(groups);
  });
});
