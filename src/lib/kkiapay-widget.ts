export type KkiapayPaymentMethod = "momo" | "card";
type KkiapayWidgetResult = { transactionId?: string; id?: string };

export async function runKkiapayWidget(input: {
  amount: number;
  key: string;
  orderId: string;
  sandbox: boolean;
  country: string;
  phone: string;
  name: string;
  email?: string;
  paymentMethod: KkiapayPaymentMethod;
}): Promise<string | null> {
  const w = window as Window & {
    openKkiapayWidget?: (options: Record<string, unknown>) => void;
    addSuccessListener?: (callback: (response: KkiapayWidgetResult) => void) => void;
    addFailedListener?: (callback: (error: unknown) => void) => void;
  };
  if (!w.openKkiapayWidget) {
    await new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-eloogo-kkiapay]');
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("Impossible de charger le paiement KKiaPay.")), { once: true });
        if (w.openKkiapayWidget) resolve();
        return;
      }
      const script = document.createElement("script");
      script.src = "https://cdn.kkiapay.me/k.js";
      script.async = true;
      script.dataset.eloogoKkiapay = "true";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Impossible de charger le paiement KKiaPay."));
      document.head.appendChild(script);
    });
  }
  if (!w.openKkiapayWidget || !w.addSuccessListener || !w.addFailedListener) {
    throw new Error("Le module de paiement KKiaPay n'est pas disponible.");
  }
  return await new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    w.addSuccessListener?.((response) => finish(String(response.transactionId ?? response.id ?? "") || null));
    w.addFailedListener?.(() => finish(null));
    w.openKkiapayWidget?.({
      amount: input.amount,
      position: "center",
      key: input.key,
      sandbox: input.sandbox,
      partnerId: input.orderId,
      data: JSON.stringify({ orderId: input.orderId }),
      phone: input.phone.replace(/\D/g, ""),
      name: input.name,
      email: input.email,
      countries: [input.country],
      paymentmethod: [input.paymentMethod],
    });
  });
}
