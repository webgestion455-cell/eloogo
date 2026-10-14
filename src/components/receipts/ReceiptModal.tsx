import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, CheckCircle2, ShieldCheck, School, Receipt, Clock, AlertCircle } from "lucide-react";
import { printOfficialReceipt, formatMoneyFr, type OfficialReceiptData } from "@/lib/pdf-export";

interface ReceiptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: OfficialReceiptData | null;
}

export function ReceiptModal({ open, onOpenChange, data }: ReceiptModalProps) {
  if (!data) return null;

  const isSchool = data.type === "school";
  const currency = data.tenantCurrency || "XOF";
  const balanceDue = data.balanceDue ?? Math.max(0, data.total - data.amountPaid);
  const isPaid = data.amountPaid > 0 && balanceDue <= 0;
  const isPartial = data.amountPaid > 0 && !isPaid;
  const isCancelled = data.paymentStatus === "cancelled";
  const isFailed = data.paymentStatus === "failed";
  const isOnlinePending = !isPaid && !isCancelled && !isFailed && /mobile money|carte bancaire/i.test(data.paymentMethod);
  const paymentLabel = isPaid
    ? "Réglé"
    : isCancelled
    ? "Paiement annulé"
    : isFailed
    ? "Paiement refusé"
    : isPartial
    ? "Partiellement réglé"
    : isOnlinePending
    ? "Paiement en attente"
    : "À régler";
  const paymentBadge = isPaid
    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
    : isPartial || isOnlinePending
    ? "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
    : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
        <DialogHeader className="border-b pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {isSchool ? (
                <div className="p-2 rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                  <School className="h-5 w-5" />
                </div>
              ) : (
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Receipt className="h-5 w-5" />
                </div>
              )}
              <div>
                <DialogTitle className="text-lg font-bold">
                  {isSchool ? "Reçu Officiel de Scolarité" : isPaid ? "Reçu de Paiement" : isCancelled ? "Commande annulée" : "Récapitulatif de paiement"}
                </DialogTitle>
                <p className="text-xs text-muted-foreground">
                  Réf : {data.receiptNumber} · {data.date}
                </p>
              </div>
            </div>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${paymentBadge}`}>
              {isPaid ? <CheckCircle2 className="h-3.5 w-3.5" /> : isPartial ? <Clock className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
              {paymentLabel}
            </span>
          </div>
        </DialogHeader>

        {/* Corps du reçu */}
        <div className="space-y-4 py-2 text-sm">
          {/* En-tête Établissement */}
          <div className="rounded-xl border bg-muted/30 p-3.5">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold text-foreground text-base">{data.tenantName}</p>
                {data.tenantAddress && <p className="text-xs text-muted-foreground">{data.tenantAddress}</p>}
                {data.tenantPhone && <p className="text-xs text-muted-foreground">{data.tenantPhone}</p>}
              </div>
              {data.tenantLogo && (
                <img src={data.tenantLogo} alt={data.tenantName} className="h-10 max-w-[120px] object-contain" />
              )}
            </div>
          </div>

          {/* Informations spécifiques */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border p-3 space-y-1.5">
              <p className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">
                {isSchool ? "Bénéficiaire / Élève" : "Client"}
              </p>
              <p className="font-bold text-foreground text-sm">
                {isSchool ? (data.studentName || "—") : (data.customerName || "Client comptant")}
              </p>
              {isSchool && (
                <>
                  {data.studentMatricule && <p className="text-muted-foreground">Matricule : <span className="font-medium text-foreground">{data.studentMatricule}</span></p>}
                  <p className="text-muted-foreground">Classe : <span className="font-medium text-foreground">{data.schoolClass || data.schoolLevel || "—"}</span></p>
                  {data.term && <p className="text-muted-foreground">Période : <span className="font-medium text-foreground">{data.term}</span></p>}
                </>
              )}
              {!isSchool && data.customerPhone && (
                <p className="text-muted-foreground">Tél : <span className="font-medium text-foreground">{data.customerPhone}</span></p>
              )}
            </div>

            <div className="rounded-xl border p-3 space-y-1.5">
              <p className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">Règlement</p>
              <p className="font-bold text-foreground text-sm">{data.paymentMethod}</p>
              {data.transactionRef && (
                <p className="text-muted-foreground truncate">Réf : <span className="font-mono text-foreground">{data.transactionRef}</span></p>
              )}
              <p className="text-muted-foreground">Date : <span className="text-foreground">{data.date}</span></p>
              <div className={`flex items-center gap-1 text-[11px] font-medium pt-1 ${isPaid ? "text-emerald-600" : "text-amber-700 dark:text-amber-300"}`}>
                {isPaid ? <ShieldCheck className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                {isPaid ? "Paiement confirmé" : isCancelled ? "Commande annulée — aucun paiement confirmé" : isFailed ? "Paiement refusé — aucun paiement confirmé" : "Document informatif — paiement non confirmé"}
              </div>
            </div>
          </div>

          {/* Lignes d'articles / frais */}
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted text-muted-foreground font-semibold">
                <tr>
                  <th className="p-2.5">Désignation</th>
                  <th className="p-2.5 text-center">Qté</th>
                  <th className="p-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((it, idx) => (
                  <tr key={idx} className="hover:bg-muted/40">
                    <td className="p-2.5 font-medium">{it.label}</td>
                    <td className="p-2.5 text-center text-muted-foreground">{it.qty ?? 1}</td>
                    <td className="p-2.5 text-right font-semibold">{formatMoneyFr(it.total, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Total */}
          <div className="flex flex-col items-end gap-1.5 rounded-xl bg-muted/40 p-3 text-xs">
            <div className="flex justify-between w-full sm:w-64">
              <span className="text-muted-foreground">Total à régler :</span>
              <span className="font-semibold">{formatMoneyFr(data.total, currency)}</span>
            </div>
            <div className={`flex justify-between w-full sm:w-64 font-bold text-sm ${data.amountPaid > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
              <span>Montant payé :</span>
              <span>{formatMoneyFr(data.amountPaid, currency)}</span>
            </div>
            {balanceDue > 0 && (
              <div className="flex justify-between w-full sm:w-64 text-destructive font-semibold">
                <span>Reste à payer :</span>
                <span>{formatMoneyFr(balanceDue, currency)}</span>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2 border-t pt-4">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="w-full sm:w-auto">
            Fermer
          </Button>
          <Button
            onClick={() => printOfficialReceipt(data)}
            className="w-full sm:w-auto gap-2 bg-teal-700 hover:bg-teal-800 text-white"
          >
            <Printer className="h-4 w-4" /> Imprimer / Télécharger le Reçu PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
