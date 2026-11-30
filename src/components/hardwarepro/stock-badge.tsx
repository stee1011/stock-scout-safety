import { stockStatus } from "@/lib/reports";
import type { InventoryItem } from "@/db/types";
import { cn } from "@/lib/utils";

export function StockBadge({ item }: { item: InventoryItem }) {
  const status = stockStatus(item);
  const label = status === "in" ? "In Stock" : status === "low" ? "Low Stock" : "Out of Stock";
  return (
    <span
      className={cn(
        "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold",
        status === "in" && "bg-success-muted text-success",
        status === "low" && "bg-warning-muted text-warning-foreground",
        status === "out" && "bg-danger-muted text-danger",
      )}
    >
      {label}
    </span>
  );
}
