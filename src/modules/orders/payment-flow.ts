export type OrderPaymentFlow = "cash" | "manual" | "online";

type PaymentFlowInput = {
  payment_flow?: string | null;
  payment_method?: string | null;
  payment_reference?: string | null;
  payment_mode?: string | null;
  payment_status?: string | null;
  status?: string | null;
};

export function resolveOrderPaymentFlow(order: PaymentFlowInput): OrderPaymentFlow {
  if (order.payment_flow === "cash" || order.payment_flow === "manual" || order.payment_flow === "online") return order.payment_flow;
  if (order.payment_method === "cash") return "cash";
  if (order.payment_method === "transfer") return "manual";
  if (order.payment_method === "mobile_money" && !order.payment_reference && order.payment_mode === "direct") return "manual";
  return "online";
}

export function orderNeedsPaymentConfirmation(order: PaymentFlowInput): boolean {
  return resolveOrderPaymentFlow(order) !== "cash" && order.payment_status !== "paid" && order.status !== "cancelled";
}
