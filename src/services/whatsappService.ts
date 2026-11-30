import { format } from "date-fns";

import type { InventoryItem, StockMovement } from "@/db/types";
import { formatMoney, roundQuantity } from "@/lib/money";

export function createOwnerMessage(text: string): string {
  return text.trim();
}

export function openWhatsApp(phone: string, message: string): boolean {
  const number = normalizeOwnerPhone(phone);
  if (!number || !message.trim()) return false;
  const url = `https://wa.me/${number}?text=${encodeURIComponent(message.trim())}`;
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  return opened !== null;
}

export function normalizeOwnerPhone(phone: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/[^\d]/g, "");
  if (trimmed.startsWith("+")) return digits;
  if (digits.startsWith("254")) return digits;
  if (digits.startsWith("0") && digits.length >= 9) return `254${digits.slice(1)}`;
  if (digits.length === 9) return `254${digits}`;
  return digits;
}

export function formatMovementMessage(movement: StockMovement, recordedBy: string): string {
  const heading =
    movement.type === "in" ? "HARDWAREPRO - STOCK RECEIVED" : "HARDWAREPRO - STOCK ISSUED";
  const qty = `${roundQuantity(movement.quantity)}`;
  return [
    heading,
    `Item: ${movement.itemName}`,
    `Quantity: ${qty}`,
    `Recorded by: ${recordedBy}`,
    `Date: ${format(new Date(movement.date), "d MMMM yyyy, h:mm a")}`,
    movement.reference ? `Reference: ${movement.reference}` : "",
    movement.counterparty ? `Party: ${movement.counterparty}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatDailySummary(params: {
  receivedQty: number;
  soldQty: number;
  salesValueLabel?: string;
  entries: number;
  workerName: string;
  dateLabel: string;
}): string {
  return [
    "HARDWAREPRO - DAILY SUMMARY",
    `Date: ${params.dateLabel}`,
    `Recorded by: ${params.workerName}`,
    `Items received: ${roundQuantity(params.receivedQty)}`,
    `Items sold: ${roundQuantity(params.soldQty)}`,
    params.salesValueLabel ? `Sales value: ${params.salesValueLabel}` : "",
    `Entries: ${params.entries}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatRestockRequest(items: InventoryItem[], workerName: string): string {
  const lines = items.map(
    (item) =>
      `- ${item.name}: on hand ${roundQuantity(item.quantity)} ${item.unit}, reorder ${item.reorderLevel}`,
  );
  return ["HARDWAREPRO - RESTOCK REQUEST", `Requested by: ${workerName}`, ...lines].join("\n");
}

export function formatWeeklySummary(params: {
  receivedQty: number;
  soldQty: number;
  entries: number;
  workerName: string;
  rangeLabel: string;
}): string {
  return [
    "HARDWAREPRO - WEEKLY SUMMARY",
    `Period: ${params.rangeLabel}`,
    `Recorded by: ${params.workerName}`,
    `Items received: ${roundQuantity(params.receivedQty)}`,
    `Items sold: ${roundQuantity(params.soldQty)}`,
    `Entries: ${params.entries}`,
  ].join("\n");
}

export function formatGoodsSummary(params: {
  rangeLabel: string;
  receivedQty: number;
  soldQty: number;
  receivedCostLabel?: string;
  soldValueLabel: string;
  profitLabel?: string;
}): string {
  return [
    "HARDWAREPRO - GOODS RECEIVED VS GOODS SOLD",
    `Period: ${params.rangeLabel}`,
    `Received quantity: ${roundQuantity(params.receivedQty)}`,
    params.receivedCostLabel ? `Received cost: ${params.receivedCostLabel}` : "",
    `Sold quantity: ${roundQuantity(params.soldQty)}`,
    `Sales value: ${params.soldValueLabel}`,
    params.profitLabel ? `Estimated profit: ${params.profitLabel}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatLowStockAlert(item: InventoryItem, currency: string): string {
  return [
    "HARDWAREPRO - LOW STOCK",
    `Item: ${item.name}`,
    `Quantity: ${roundQuantity(item.quantity)} ${item.unit}`,
    `Reorder level: ${item.reorderLevel}`,
    `Selling price: ${formatMoney(item.sellingPrice, currency)}`,
  ].join("\n");
}

/**
 * PLACEHOLDER: WhatsApp Business Cloud API / Twilio
 *
 * When a server-side integration is added, replace openWhatsApp() with an authenticated
 * API call. Keep payloads identical to the templates above. Do not send from the browser
 * with a long-lived Cloud API token.
 */
export async function sendViaBusinessApiPlaceholder(
  _phone: string,
  _message: string,
): Promise<never> {
  throw new Error("WhatsApp Business Cloud API is not configured on this device.");
}
