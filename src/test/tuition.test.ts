import { describe, expect, it } from "vitest";
import { buildTuitionSummary } from "@/lib/tuition";

describe("school tuition balances", () => {
  it("aggregates linked installments and computes the remaining balance", () => {
    const result = buildTuitionSummary(
      [{ id: "c1", term: "Trimestre 1", amount_due: 1000, due_date: "2030-10-01", status: "à payer" }],
      [
        { term: "Trimestre 1", amount: 400, charge_id: "c1" },
        { term: "Trimestre 1", amount: 600, charge_id: "c1" },
      ],
      new Date("2030-01-01"),
    );
    expect(result.rows[0].paid).toBe(1000);
    expect(result.rows[0].balance).toBe(0);
    expect(result.rows[0].computed_status).toBe("Payé");
    expect(result.totalBalance).toBe(0);
  });

  it("marks partial and overdue balances correctly", () => {
    const result = buildTuitionSummary(
      [
        { id: "c1", term: "T1", amount_due: 1000, due_date: "2030-12-01", status: null },
        { id: "c2", term: "T2", amount_due: 500, due_date: "2029-01-01", status: null },
      ],
      [{ term: "T1", amount: 250, charge_id: "c1" }],
      new Date("2030-01-01"),
    );
    expect(result.rows.map((row) => row.computed_status)).toEqual(["Partiel", "En retard"]);
    expect(result.totalBalance).toBe(1250);
  });

  it("does not count an unpaid fee record as money received", () => {
    const result = buildTuitionSummary(
      [{ id: "c1", term: "T1", amount_due: 100, due_date: null, status: null }],
      [{ term: "T1", amount: 100, charge_id: "c1", status: "à payer" }],
      new Date("2030-01-01"),
    );
    expect(result.rows[0].paid).toBe(0);
    expect(result.rows[0].balance).toBe(100);
    expect(result.totalPaid).toBe(0);
  });

  it("matches legacy payments only when a term has one charge", () => {
    const result = buildTuitionSummary(
      [
        { id: "c1", term: "T1", amount_due: 100, due_date: null, status: null },
        { id: "c2", term: "T2", amount_due: 100, due_date: null, status: null },
        { id: "c3", term: "T2", amount_due: 200, due_date: null, status: null },
      ],
      [{ term: "T1", amount: 50 }, { term: "T2", amount: 25 }],
      new Date("2030-01-01"),
    );
    expect(result.rows[0].balance).toBe(50);
    expect(result.rows[1].paid).toBe(0);
    expect(result.rows[2].paid).toBe(0);
    expect(result.unallocatedPayments).toBe(1);
  });
});
