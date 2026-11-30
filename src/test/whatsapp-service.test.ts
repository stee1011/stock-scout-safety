import { describe, expect, it } from "vitest";

import { formatDailySummary } from "@/services/whatsappService";

describe("formatDailySummary", () => {
  it("includes sales value without exposing cost or profit", () => {
    const summary = formatDailySummary({
      receivedQty: 4,
      soldQty: 3,
      salesValueLabel: "KES 1,200.00",
      entries: 2,
      workerName: "Worker",
      dateLabel: "30 November 2026",
    });

    expect(summary).toContain("Sales value: KES 1,200.00");
    expect(summary).not.toContain("Cost");
    expect(summary).not.toContain("Profit");
  });
});
