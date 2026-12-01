/** Worksheet arithmetic in cents; these values are not a filed AADE balance. */
export interface VatScenario {
  output: number;
  input: number;
  openingCredit: number;
  payments: number;
  purchaseGross: number;
  purchaseVatRate: number;
  eligiblePercent: number;
}
export function vatScenario(value: VatScenario) {
  const purchaseVat = Math.round(value.purchaseGross * value.purchaseVatRate / (100 + value.purchaseVatRate));
  const deductiblePurchaseVat = Math.round(purchaseVat * value.eligiblePercent / 100);
  const ledgerPosition = value.output - value.input;
  const reconciledPosition = ledgerPosition - value.openingCredit - value.payments;
  const afterPurchase = reconciledPosition - deductiblePurchaseVat;
  // A VAT credit is not assumed to be immediately refunded as cash.
  const immediateReduction = Math.max(0, reconciledPosition) - Math.max(0, afterPurchase);
  return { purchaseVat, deductiblePurchaseVat, ledgerPosition, reconciledPosition, afterPurchase,
    immediateReduction, cashAfterVatReduction: value.purchaseGross - immediateReduction };
}
export function euroInput(raw: string): number | null {
  if (!/^-?\d{1,9}([.,]\d{0,2})?$/.test(raw)) return null;
  return Math.round(Number(raw.replace(",", ".")) * 100);
}
