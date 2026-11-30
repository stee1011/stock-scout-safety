import { describe, expect, it } from "vitest";

import { canAccessSection, canViewCosts, isSensitiveMovementVisible, stockOutError } from "@/lib/local-auth";

describe("HardwarePro local access rules", () => {
  it("blocks a stock-out request above available quantity", () => {
    expect(stockOutError(12, 13)).toBe("Only 12 units are available.");
    expect(stockOutError(12, 12)).toBeNull();
  });

  it("keeps cost and profit information admin-only", () => {
    expect(canViewCosts("admin")).toBe(true);
    expect(canViewCosts("worker")).toBe(false);
  });

  it("limits workers to their own movement history", () => {
    expect(isSensitiveMovementVisible("worker", "worker-a", "worker-a")).toBe(true);
    expect(isSensitiveMovementVisible("worker", "worker-b", "worker-a")).toBe(false);
    expect(isSensitiveMovementVisible("admin", "worker-b", "worker-a")).toBe(true);
  });

  it("denies worker access to user management and settings", () => {
    expect(canAccessSection("worker", "users")).toBe(false);
    expect(canAccessSection("worker", "settings")).toBe(false);
    expect(canAccessSection("admin", "users")).toBe(true);
  });
});