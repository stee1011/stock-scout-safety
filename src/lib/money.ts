export function toMinorUnits(major: number): number {
  if (!Number.isFinite(major)) return 0;
  return Math.round(major * 100);
}

export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return minor / 100;
}

export function lineTotalMinor(quantity: number, unitMinor: number): number {
  return Math.round(roundQuantity(quantity) * unitMinor);
}

export function roundQuantity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

export function formatMoney(minor: number, currency = "KES"): string {
  return `${currency} ${fromMinorUnits(minor).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function weightedAverageCost(
  onHand: number,
  currentCostMinor: number,
  receivedQty: number,
  receivedCostMinor: number,
): number {
  const qty = roundQuantity(onHand);
  const incoming = roundQuantity(receivedQty);
  const nextQty = roundQuantity(qty + incoming);
  if (nextQty <= 0) return receivedCostMinor;
  return Math.round((qty * currentCostMinor + incoming * receivedCostMinor) / nextQty);
}

export function estimatedProfitMinor(quantity: number, unitPriceMinor: number, unitCostMinor: number): number {
  return lineTotalMinor(quantity, unitPriceMinor) - lineTotalMinor(quantity, unitCostMinor);
}
