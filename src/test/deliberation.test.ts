import { describe, expect, it } from "vitest";
import { weightedAverage, mention, decision, deliberate } from "@/lib/deliberation";

describe("délibérations", () => {
  it("moyenne pondérée par coefficients", () => {
    expect(weightedAverage([{ score: 10, coef: 1 }, { score: 16, coef: 2 }])).toBe(14);
  });
  it("mentions", () => {
    expect(mention(16)).toBe("Très bien");
    expect(mention(14)).toBe("Bien");
    expect(mention(12)).toBe("Assez bien");
    expect(mention(10)).toBe("Passable");
    expect(mention(9.99)).toBe("Insuffisant");
  });
  it("admis à partir de 10", () => {
    expect(decision(10)).toBe("Admis(e)");
    expect(decision(9.5)).toBe("Redouble");
  });
  it("classement ex aequo", () => {
    const r = deliberate([
      { student: "A", subject: "Maths", score: 12, coef: 1, term: "T1" },
      { student: "B", subject: "Maths", score: 12, coef: 1, term: "T1" },
      { student: "C", subject: "Maths", score: 15, coef: 1, term: "T1" },
    ], "T1");
    expect(r.map((x) => [x.student, x.rank])).toEqual([["C", 1], ["A", 2], ["B", 2]]);
  });
});
