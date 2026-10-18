export type TuitionCharge = {
  id: string;
  term: string;
  amount_due: number | null;
  due_date: string | null;
  status: string | null;
};
export type TuitionPayment = {
  term: string;
  amount: number | null;
  date?: string | null;
  charge_id?: string | null;
  method?: string | null;
  receipt_no?: string | null;
  status?: string | null;
};
export type TuitionBalanceRow = TuitionCharge & {
  paid: number;
  balance: number;
  computed_status: "Payé" | "Partiel" | "En retard" | "À payer";
};

export function buildTuitionSummary(charges: TuitionCharge[], payments: TuitionPayment[], now = new Date()) {
  const chargesPerTerm = new Map<string, number>();
  for (const charge of charges) chargesPerTerm.set(charge.term, (chargesPerTerm.get(charge.term) ?? 0) + 1);

  const allocatedPaymentIds = new Set<number>();
  const chargeIds = new Set(charges.map((charge) => charge.id));
  const paymentAmount = (payment: TuitionPayment) => payment.status === "à payer" ? 0 : Math.max(0, Number(payment.amount) || 0);
  const rows: TuitionBalanceRow[] = charges.map((charge) => {
    const allocated = payments.flatMap((payment, index) => {
      if (payment.charge_id && payment.charge_id === charge.id) {
        allocatedPaymentIds.add(index);
        return [{ amount: paymentAmount(payment) }];
      }
      // Older school records stored the visible charge label instead of its UUID.
      // Fall back to the term only when that legacy reference cannot match a real charge ID
      // and the term identifies exactly one charge.
      const legacyOrUnlinked = !payment.charge_id || !chargeIds.has(payment.charge_id);
      if (legacyOrUnlinked && payment.term === charge.term && chargesPerTerm.get(charge.term) === 1) {
        allocatedPaymentIds.add(index);
        return [{ amount: paymentAmount(payment) }];
      }
      return [];
    });
    const paid = allocated.reduce((sum, payment) => sum + payment.amount, 0);
    const due = Math.max(0, Number(charge.amount_due) || 0);
    const balance = Math.max(0, due - paid);
    let computed_status: TuitionBalanceRow["computed_status"] = "À payer";
    if (balance <= 0) computed_status = "Payé";
    else if (paid > 0) computed_status = "Partiel";
    else if (charge.due_date && new Date(charge.due_date).getTime() < now.getTime()) computed_status = "En retard";
    return { ...charge, paid, balance, computed_status };
  });

  return {
    rows,
    totalDue: rows.reduce((sum, row) => sum + Math.max(0, Number(row.amount_due) || 0), 0),
    totalPaid: payments.reduce((sum, payment) => sum + paymentAmount(payment), 0),
    totalBalance: rows.reduce((sum, row) => sum + row.balance, 0),
    unallocatedPayments: payments.filter((_, index) => !allocatedPaymentIds.has(index)).length,
  };
}
