import { describe, expect, it } from "vitest";
import { buildTuitionSummary, type TuitionCharge, type TuitionPayment } from "@/lib/tuition";

const charge: TuitionCharge = {
  id: "charge-1",
  term: "1ère tranche",
  amount_due: 1000,
  due_date: null,
  status: "à payer",
};

describe("buildTuitionSummary", () => {
  it("allocates payments by the stable tuition-charge ID", () => {
    const payment: TuitionPayment = {
      term: charge.term,
      amount: 250,
      charge_id: charge.id,
      status: "payé",
    };

    const summary = buildTuitionSummary([charge], [payment], new Date("2026-10-18T12:00:00Z"));

    expect(summary.rows[0]?.paid).toBe(250);
    expect(summary.rows[0]?.balance).toBe(750);
    expect(summary.totalBalance).toBe(750);
    expect(summary.unallocatedPayments).toBe(0);
  });

  it("keeps legacy label-based references working when the term uniquely identifies a charge", () => {
    const payment: TuitionPayment = {
      term: charge.term,
      amount: 200,
      charge_id: "Ancien libellé étudiant",
      status: "payé",
    };

    const summary = buildTuitionSummary([charge], [payment], new Date("2026-10-18T12:00:00Z"));

    expect(summary.rows[0]?.paid).toBe(200);
    expect(summary.rows[0]?.balance).toBe(800);
    expect(summary.unallocatedPayments).toBe(0);
  });

  it("does not guess when multiple charges share the same term", () => {
    const secondCharge: TuitionCharge = { ...charge, id: "charge-2" };
    const payment: TuitionPayment = {
      term: charge.term,
      amount: 200,
      charge_id: "Ancien libellé étudiant",
      status: "payé",
    };

    const summary = buildTuitionSummary([charge, secondCharge], [payment], new Date("2026-10-18T12:00:00Z"));

    expect(summary.rows.every((row) => row.paid === 0)).toBe(true);
    expect(summary.unallocatedPayments).toBe(1);
  });
});
