import { describe, expect, it } from "vitest";
import initSqlJs from "sql.js";
import path from "node:path";

import type { LocalStoreData } from "@/db/types";
import { readSqliteBackupBytes, serializeSqliteBackupData } from "@/db/sqlite-backup";

const sampleItem = {
  id: "item-1",
  name: "Hammer",
  sku: "HWP-0001",
  barcode: "123456",
  category: "Tools",
  unit: "pieces" as const,
  costPrice: 74000,
  sellingPrice: 105000,
  quantity: 3,
  openingQuantity: 4,
  reorderLevel: 1,
  supplier: "Supplier",
  shelfLocation: "A-1",
  notes: "",
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
  archived: false,
};

const sampleData: LocalStoreData = {
  items: [
    sampleItem,
    {
      ...sampleItem,
      id: "item-2",
      name: "Cement",
      sku: "HWP-0002",
      quantity: 7,
      sellingPrice: 85000,
    },
  ],
  users: [],
  movements: [],
  audit: [],
  messages: [],
  settings: {
    id: "main",
    companyName: "HardwarePro",
    ownerPhone: "",
    currency: "KES",
    categories: ["Tools"],
    darkMode: false,
    alertsEnabled: true,
    lastBackupAt: "",
    lastEntriesExportAt: "",
    largeSaleThreshold: 2000000,
    alertLowStock: true,
    alertOutOfStock: true,
    alertLargeSale: true,
    alertDailySummary: true,
    alertWeeklySummary: true,
  },
  importedDocuments: [],
};

describe("HardwarePro SQLite backup", () => {
  it("writes a valid SQLite file that restores the complete local data", async () => {
    const bytes = await serializeSqliteBackupData(sampleData);

    expect(new TextDecoder().decode(bytes.slice(0, 15))).toBe("SQLite format 3");
    const SQL = await initSqlJs({
      locateFile: (fileName) =>
        path.join(process.cwd(), "node_modules", "sql.js", "dist", fileName),
    });
    const database = new SQL.Database(bytes);
    const itemRows = database.exec("SELECT id, name, sku, quantity, price FROM items")[0]?.values;
    database.close();
    expect(itemRows).toEqual([
      ["item-1", "Hammer", "HWP-0001", 3, 105000],
      ["item-2", "Cement", "HWP-0002", 7, 85000],
    ]);

    const backup = await readSqliteBackupBytes(bytes);

    expect(backup.app).toBe("HardwarePro");
    expect(backup.version).toBe(1);
    expect(backup.data).toEqual(sampleData);
  });
});
