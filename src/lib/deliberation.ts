export type GradeRow = { student: string; subject: string; score: number; coef: number; term: string };

/** Weighted average (sum(score*coef)/sum(coef)), rounded to 2 decimals; null when nothing to average. */
export function weightedAverage(rows: { score: number; coef: number }[]): number | null {
  const valid = rows.filter((r) => Number.isFinite(r.score) && r.score >= 0 && r.score <= 20);
  const totalCoef = valid.reduce((s, r) => s + (r.coef > 0 ? r.coef : 1), 0);
  if (!totalCoef) return null;
  const sum = valid.reduce((s, r) => s + r.score * (r.coef > 0 ? r.coef : 1), 0);
  return Math.round((sum / totalCoef) * 100) / 100;
}

export function mention(avg: number | null): string {
  if (avg === null) return "—";
  if (avg >= 16) return "Très bien";
  if (avg >= 14) return "Bien";
  if (avg >= 12) return "Assez bien";
  if (avg >= 10) return "Passable";
  return "Insuffisant";
}

export function decision(avg: number | null, passMark = 10): string {
  if (avg === null) return "Non classé";
  return avg >= passMark ? "Admis(e)" : "Redouble";
}

export type Result = { student: string; average: number | null; rank: number; mention: string; decision: string; subjects: Record<string, number | null> };

/** Computes per-student results for a period ("Année" = mean of the period averages) with competition ranking. */
export function deliberate(rows: GradeRow[], term: string, passMark = 10): Result[] {
  const students = [...new Set(rows.map((r) => r.student))];
  const out = students.map((st) => {
    const mine = rows.filter((r) => r.student === st);
    let average: number | null;
    const scoped = term === "Année" ? mine : mine.filter((r) => r.term === term);
    if (term === "Année") {
      const terms = [...new Set(mine.map((r) => r.term))];
      const avgs = terms.map((t) => weightedAverage(mine.filter((r) => r.term === t))).filter((a): a is number => a !== null);
      average = avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 100) / 100 : null;
    } else average = weightedAverage(scoped);
    const subjects: Record<string, number | null> = {};
    for (const sub of new Set(scoped.map((r) => r.subject))) subjects[sub] = weightedAverage(scoped.filter((r) => r.subject === sub));
    return { student: st, average, rank: 0, mention: mention(average), decision: decision(average, passMark), subjects };
  }).filter((r) => r.average !== null || term !== "Année");
  const sorted = [...out].sort((a, b) => (b.average ?? -1) - (a.average ?? -1));
  sorted.forEach((r, i) => { r.rank = i > 0 && sorted[i - 1]!.average === r.average ? sorted[i - 1]!.rank : i + 1; });
  return sorted.filter((r) => r.average !== null);
}
