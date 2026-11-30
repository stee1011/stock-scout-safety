import { endOfDay, endOfMonth, endOfWeek, startOfDay, startOfMonth, startOfWeek } from "date-fns";

import type { InventoryItem, StockMovement, UserRole } from "@/db/types";
import { estimatedProfitMinor, lineTotalMinor } from "@/lib/money";

export type ReportRangeKey = "today" | "week" | "month" | "custom";

export interface DateRange {
  start: Date;
  end: Date;
}

export function rangeFromKey(key: ReportRangeKey, custom?: DateRange): DateRange {
  const now = new Date();
  if (key === "today") return { start: startOfDay(now), end: endOfDay(now) };
  if (key === "week") return { start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) };
  if (key === "month") return { start: startOfMonth(now), end: endOfMonth(now) };
  return custom ?? { start: startOfDay(now), end: endOfDay(now) };
}

export function movementInRange(movement: StockMovement, range: DateRange): boolean {
  const time = new Date(movement.date).getTime();
  return time >= range.start.getTime() && time <= range.end.getTime();
}

export function isActiveLedgerMovement(movement: StockMovement): boolean {
  return !movement.voided && !movement.voidOf;
}

export function visibleMovements(
  movements: StockMovement[],
  role: UserRole,
  userId: string,
  options?: { includeVoided?: boolean },
): StockMovement[] {
  return movements.filter((movement) => {
    if (!options?.includeVoided && !isActiveLedgerMovement(movement)) return false;
    if (options?.includeVoided && movement.voidOf) return false;
    if (role === "admin") return true;
    return movement.userId === userId;
  });
}

export interface GoodsReport {
  received: StockMovement[];
  sold: StockMovement[];
  receivedQty: number;
  soldQty: number;
  receivedCost: number;
  soldValue: number;
  netDifference: number;
  estimatedProfit: number;
}

export function buildGoodsReport(movements: StockMovement[]): GoodsReport {
  const received = movements.filter((movement) => movement.type === "in");
  const sold = movements.filter((movement) => movement.type === "out");
  const receivedQty = received.reduce((sum, movement) => sum + movement.quantity, 0);
  const soldQty = sold.reduce((sum, movement) => sum + movement.quantity, 0);
  const receivedCost = received.reduce((sum, movement) => sum + movement.total, 0);
  const soldValue = sold.reduce((sum, movement) => sum + movement.total, 0);
  const estimatedProfit = sold.reduce(
    (sum, movement) => sum + estimatedProfitMinor(movement.quantity, movement.unitPrice, movement.unitCost),
    0,
  );
  return {
    received,
    sold,
    receivedQty,
    soldQty,
    receivedCost,
    soldValue,
    netDifference: soldValue - receivedCost,
    estimatedProfit,
  };
}

export function stockStatus(item: InventoryItem): "in" | "low" | "out" {
  if (item.quantity <= 0) return "out";
  if (item.quantity <= item.reorderLevel) return "low";
  return "in";
}

export function inventoryValueMinor(items: InventoryItem[]): number {
  return items
    .filter((item) => !item.archived)
    .reduce((sum, item) => sum + lineTotalMinor(item.quantity, item.costPrice), 0);
}

export function ledgerQuantity(item: InventoryItem, movements: StockMovement[]): number {
  return movements
    .filter((movement) => movement.itemId === item.id && isActiveLedgerMovement(movement))
    .reduce((sum, movement) => {
      if (movement.type === "in") return sum + Math.abs(movement.quantity);
      if (movement.type === "out") return sum - Math.abs(movement.quantity);
      return sum + movement.quantity;
    }, item.openingQuantity);
}

export function ledgerQuantityAt(item: InventoryItem, movements: StockMovement[], at: Date): number {
  return ledgerQuantity(
    item,
    movements.filter((movement) => new Date(movement.date).getTime() < at.getTime()),
  );
}

export function openingAndClosingQty(
  items: InventoryItem[],
  movements: StockMovement[],
  range: DateRange,
): { opening: number; closing: number } {
  const active = items.filter((item) => !item.archived);
  const opening = active.reduce((sum, item) => sum + ledgerQuantityAt(item, movements, range.start), 0);
  const closing = active.reduce((sum, item) => sum + ledgerQuantityAt(item, movements, new Date(range.end.getTime() + 1)), 0);
  return { opening, closing };
}
