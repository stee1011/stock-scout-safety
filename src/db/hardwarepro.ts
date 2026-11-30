import Dexie, { type Table } from "dexie";

import { sha256Hex } from "@/lib/checksum";
import { hashPassword } from "@/lib/local-auth";
import { lineTotalMinor, roundQuantity, toMinorUnits, weightedAverageCost } from "@/lib/money";
import { ledgerQuantity } from "@/lib/reports";
import { queueSnapshot, registerSnapshotLoader } from "@/db/snapshots";
import { queueSqliteBackup } from "@/db/sqlite-backup";
import type {
  AppSettings,
  BackupFile,
  ExchangeFile,
  ImportedDocument,
  InventoryItem,
  LocalStoreData,
  LocalUser,
  MovementInput,
  OwnerMessage,
  StockMovement,
  AuditEntry,
  WorkerImportPreview,
} from "@/db/types";

interface SchemaVersion {
  version: number;
  appliedAt: string;
}

class HardwareDatabase extends Dexie {
  declare items: Table<InventoryItem, string>;
  declare users: Table<LocalUser, string>;
  declare movements: Table<StockMovement, string>;
  declare audit: Table<AuditEntry, string>;
  declare messages: Table<OwnerMessage, string>;
  declare settings: Table<AppSettings, string>;
  declare schemaVersions: Table<SchemaVersion, number>;
  declare importedDocuments: Table<ImportedDocument, string>;

  constructor() {
    super("hardwarepro-device-store");
    this.version(1).stores({
      items: "id,&sku,&barcode,name,category,quantity,archived,updatedAt",
      users: "id,&username,role,active",
      movements: "id,itemId,type,date,userId,createdAt",
      audit: "id,entity,actorId,createdAt",
      messages: "id,status,createdAt,createdBy",
      settings: "id",
      schemaVersions: "version,appliedAt",
    });
    this.version(2).stores({
      items: "id,&sku,&barcode,name,category,quantity,archived,updatedAt",
      users: "id,&username,role,active",
      movements: "id,itemId,type,date,userId,createdAt",
      audit: "id,entity,actorId,createdAt",
      messages: "id,status,createdAt,createdBy",
      settings: "id",
      schemaVersions: "version,appliedAt",
      importedDocuments: "id,importedAt",
    });
  }
}

let database: HardwareDatabase | undefined;

function getDatabase(): HardwareDatabase {
  if (!database) database = new HardwareDatabase();
  return database;
}

function persistSnapshot(): void {
  queueSnapshot();
  queueSqliteBackup();
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeAudit(
  actorId: string,
  actorName: string,
  action: string,
  entity: string,
  entityId: string,
  details: string,
): AuditEntry {
  return {
    id: crypto.randomUUID(),
    action,
    entity,
    entityId,
    actorId,
    actorName,
    details,
    createdAt: nowIso(),
  };
}

export const defaultSettings: AppSettings = {
  id: "main",
  companyName: "HardwarePro",
  ownerPhone: "",
  currency: "KES",
  categories: [
    "Tools",
    "Cement and Concrete",
    "Nails and Fasteners",
    "Paint",
    "Plumbing",
    "Electrical",
    "Timber",
    "Roofing",
    "Other",
  ],
  darkMode: false,
  alertsEnabled: true,
  lastBackupAt: "",
  lastEntriesExportAt: "",
  largeSaleThreshold: toMinorUnits(20000),
  alertLowStock: true,
  alertOutOfStock: true,
  alertLargeSale: true,
  alertDailySummary: true,
  alertWeeklySummary: true,
};

function mergeSettings(value: AppSettings | undefined): AppSettings {
  return { ...defaultSettings, ...value, id: "main" };
}

function normalizeItem(item: InventoryItem): InventoryItem {
  return {
    ...item,
    openingQuantity: item.openingQuantity ?? item.quantity,
    quantity: roundQuantity(item.quantity),
  };
}

function normalizeMovement(movement: StockMovement): StockMovement {
  return {
    ...movement,
    unitCost: movement.unitCost ?? 0,
    quantity: roundQuantity(movement.quantity),
  };
}

async function seedInitialData(db: HardwareDatabase): Promise<void> {
  const timestamp = nowIso();
  const adminPassword = await hashPassword("Admin@123");
  const workerPassword = await hashPassword("Worker@123");
  const items: InventoryItem[] = [
    {
      id: "item-hammer",
      name: "Claw hammer, 16 oz",
      sku: "HWP-0001",
      barcode: "HP100100001",
      category: "Tools",
      unit: "pieces",
      costPrice: toMinorUnits(740),
      sellingPrice: toMinorUnits(1050),
      quantity: 20,
      openingQuantity: 24,
      reorderLevel: 8,
      supplier: "Builders Supply Co.",
      shelfLocation: "A-01",
      notes: "Fibreglass handle",
      createdAt: timestamp,
      updatedAt: timestamp,
      archived: false,
    },
    {
      id: "item-cement",
      name: "Cement, 50 kg bag",
      sku: "HWP-0002",
      barcode: "HP100100002",
      category: "Cement and Concrete",
      unit: "bags",
      costPrice: toMinorUnits(690),
      sellingPrice: toMinorUnits(850),
      quantity: 92,
      openingQuantity: 42,
      reorderLevel: 20,
      supplier: "Eastland Cement",
      shelfLocation: "Yard-02",
      notes: "Keep dry",
      createdAt: timestamp,
      updatedAt: timestamp,
      archived: false,
    },
    {
      id: "item-nails",
      name: "Galvanised nails, 4 in",
      sku: "HWP-0003",
      barcode: "HP100100003",
      category: "Nails and Fasteners",
      unit: "boxes",
      costPrice: toMinorUnits(380),
      sellingPrice: toMinorUnits(520),
      quantity: 6,
      openingQuantity: 6,
      reorderLevel: 10,
      supplier: "Metro Fasteners",
      shelfLocation: "B-04",
      notes: "Five kilogram box",
      createdAt: timestamp,
      updatedAt: timestamp,
      archived: false,
    },
    {
      id: "item-paint",
      name: "Interior paint, 20 L",
      sku: "HWP-0004",
      barcode: "HP100100004",
      category: "Paint",
      unit: "litres",
      costPrice: toMinorUnits(420),
      sellingPrice: toMinorUnits(580),
      quantity: 120,
      openingQuantity: 120,
      reorderLevel: 40,
      supplier: "Colorcraft Kenya",
      shelfLocation: "C-02",
      notes: "White, matt finish",
      createdAt: timestamp,
      updatedAt: timestamp,
      archived: false,
    },
    {
      id: "item-pipe",
      name: "PVC pipe, 3 m",
      sku: "HWP-0005",
      barcode: "HP100100005",
      category: "Plumbing",
      unit: "pieces",
      costPrice: toMinorUnits(320),
      sellingPrice: toMinorUnits(450),
      quantity: 0,
      openingQuantity: 0,
      reorderLevel: 12,
      supplier: "Pipe and Fitting Depot",
      shelfLocation: "Yard-05",
      notes: "Class D",
      createdAt: timestamp,
      updatedAt: timestamp,
      archived: false,
    },
  ];
  const admin: LocalUser = {
    id: "user-admin",
    username: "admin",
    displayName: "Store Administrator",
    role: "admin",
    passwordHash: adminPassword.hash,
    passwordSalt: adminPassword.salt,
    active: true,
    mustChangePassword: true,
    createdAt: timestamp,
  };
  const worker: LocalUser = {
    id: "user-worker",
    username: "worker",
    displayName: "Counter Staff",
    role: "worker",
    passwordHash: workerPassword.hash,
    passwordSalt: workerPassword.salt,
    active: true,
    mustChangePassword: false,
    createdAt: timestamp,
  };
  const sampleMovements: StockMovement[] = [
    {
      id: "movement-demo-in",
      itemId: "item-cement",
      itemName: "Cement, 50 kg bag",
      sku: "HWP-0002",
      type: "in",
      quantity: 50,
      unitCost: toMinorUnits(690),
      unitPrice: toMinorUnits(690),
      total: lineTotalMinor(50, toMinorUnits(690)),
      counterparty: "Eastland Cement",
      reference: "DEMO-PO-001",
      date: timestamp,
      userId: "user-admin",
      userName: "Store Administrator",
      createdAt: timestamp,
    },
    {
      id: "movement-demo-out",
      itemId: "item-hammer",
      itemName: "Claw hammer, 16 oz",
      sku: "HWP-0001",
      type: "out",
      quantity: 4,
      unitCost: toMinorUnits(740),
      unitPrice: toMinorUnits(1050),
      total: lineTotalMinor(4, toMinorUnits(1050)),
      counterparty: "Walk-in customers",
      reference: "DEMO-SALE-001",
      date: timestamp,
      userId: "user-admin",
      userName: "Store Administrator",
      createdAt: timestamp,
    },
  ];

  await db.transaction(
    "rw",
    [db.items, db.users, db.movements, db.audit, db.messages, db.settings, db.schemaVersions, db.importedDocuments],
    async () => {
      await db.items.bulkAdd(items);
      await db.users.bulkAdd([admin, worker]);
      await db.movements.bulkAdd(sampleMovements);
      await db.settings.add(defaultSettings);
      await db.audit.add(
        makeAudit("user-admin", "Store Administrator", "Seeded", "database", "initial", "Initial demonstration inventory created."),
      );
      await db.schemaVersions.add({ version: 2, appliedAt: timestamp });
    },
  );
}

export async function initializeLocalStore(): Promise<void> {
  const db = getDatabase();
  await db.open();
  registerSnapshotLoader(loadLocalStore);
  if ((await db.users.count()) === 0) {
    await seedInitialData(db);
    persistSnapshot();
  }
  const current = await db.settings.get("main");
  if (!current) await db.settings.put(defaultSettings);
  else await db.settings.put(mergeSettings(current));
}

export async function loadLocalStore(): Promise<LocalStoreData> {
  const db = getDatabase();
  const [items, users, movements, audit, messages, settings, importedDocuments] = await Promise.all([
    db.items.toArray(),
    db.users.toArray(),
    db.movements.toArray(),
    db.audit.toArray(),
    db.messages.toArray(),
    db.settings.get("main"),
    db.importedDocuments.toArray(),
  ]);
  return {
    items: items.map(normalizeItem).sort((a, b) => a.name.localeCompare(b.name)),
    users: users.sort((a, b) => a.displayName.localeCompare(b.displayName)),
    movements: movements.map(normalizeMovement).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    audit: audit.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    messages: messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    settings: mergeSettings(settings),
    importedDocuments,
  };
}

export async function authenticateLocalUser(username: string, password: string): Promise<LocalUser | null> {
  const normalized = username.trim().toLocaleLowerCase();
  const user = await getDatabase().users.where("username").equals(normalized).first();
  if (!user || !user.active) return null;
  const { verifyPassword } = await import("@/lib/local-auth");
  return (await verifyPassword(password, user)) ? user : null;
}

export async function findLocalUser(id: string): Promise<LocalUser | undefined> {
  return getDatabase().users.get(id);
}

export async function updateLocalPassword(userId: string, password: string): Promise<LocalUser> {
  const db = getDatabase();
  const user = await db.users.get(userId);
  if (!user) throw new Error("The user account could not be found.");
  const credentials = await hashPassword(password);
  const updated = { ...user, passwordHash: credentials.hash, passwordSalt: credentials.salt, mustChangePassword: false };
  await db.transaction("rw", [db.users, db.audit], async () => {
    await db.users.put(updated);
    await db.audit.add(makeAudit(user.id, user.displayName, "Password changed", "user", user.id, "Account password updated."));
  });
  persistSnapshot();
  return updated;
}

export async function saveInventoryItem(
  input: Omit<InventoryItem, "id" | "createdAt" | "updatedAt" | "archived" | "sku" | "openingQuantity"> & {
    id?: string;
    sku?: string;
    openingQuantity?: number;
  },
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<InventoryItem> {
  const db = getDatabase();
  const saved = await db.transaction("rw", [db.items, db.audit], async () => {
    const activeItems = await db.items.filter((item) => !item.archived).toArray();
    const duplicate = activeItems.find((item) => {
      if (item.id === input.id) return false;
      return (
        item.name.trim().toLocaleLowerCase() === input.name.trim().toLocaleLowerCase() ||
        Boolean(input.sku && item.sku.trim().toLocaleLowerCase() === input.sku.trim().toLocaleLowerCase()) ||
        Boolean(input.barcode && item.barcode?.trim() === input.barcode.trim())
      );
    });
    if (duplicate) throw new Error("An active item already uses that name, SKU, or barcode.");

    let sku = input.sku?.trim();
    if (!sku) {
      const currentCount = await db.items.count();
      sku = `HWP-${String(currentCount + 1).padStart(4, "0")}`;
      while (await db.items.where("sku").equals(sku).first()) {
        sku = `HWP-${String(Number(sku.slice(4)) + 1).padStart(4, "0")}`;
      }
    }
    const previous = input.id ? await db.items.get(input.id) : undefined;
    const timestamp = nowIso();
    const quantity = roundQuantity(input.quantity);
    const item: InventoryItem = {
      name: input.name,
      category: input.category,
      unit: input.unit,
      costPrice: input.costPrice,
      sellingPrice: input.sellingPrice,
      quantity,
      reorderLevel: input.reorderLevel,
      supplier: input.supplier,
      shelfLocation: input.shelfLocation,
      notes: input.notes,
      sku,
      id: input.id ?? crypto.randomUUID(),
      createdAt: previous?.createdAt ?? timestamp,
      updatedAt: timestamp,
      archived: previous?.archived ?? false,
      openingQuantity: previous?.openingQuantity ?? input.openingQuantity ?? quantity,
    };
    const barcode = input.barcode ?? previous?.barcode;
    if (barcode) item.barcode = barcode;
    if (input.photo) item.photo = input.photo;
    else if (previous?.photo) item.photo = previous.photo;
    await db.items.put(item);
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, previous ? "Item updated" : "Item added", "item", item.id, item.name),
    );
    return item;
  });
  persistSnapshot();
  return saved;
}

export async function archiveInventoryItem(
  itemId: string,
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  const db = getDatabase();
  const item = await db.items.get(itemId);
  if (!item) throw new Error("The item could not be found.");
  await db.transaction("rw", [db.items, db.audit], async () => {
    await db.items.put({ ...item, archived: true, updatedAt: nowIso() });
    await db.audit.add(makeAudit(actor.id, actor.displayName, "Item archived", "item", itemId, item.name));
  });
  persistSnapshot();
}

export async function recordStockMovements(
  inputs: MovementInput[],
  actor: Pick<LocalUser, "id" | "displayName" | "role">,
): Promise<StockMovement[]> {
  if (inputs.length === 0) throw new Error("Add at least one item before saving.");
  if (actor.role !== "admin" && inputs.some((input) => input.type === "adjust")) {
    throw new Error("Adjustments can only be recorded by an administrator.");
  }
  const db = getDatabase();
  const recorded = await db.transaction("rw", [db.items, db.movements, db.audit], async () => {
    const recorded: StockMovement[] = [];
    for (const input of inputs) {
      const item = await db.items.get(input.itemId);
      if (!item || item.archived) throw new Error("One of the selected items is no longer available.");
      const quantity = roundQuantity(input.quantity);
      if (!Number.isFinite(quantity) || quantity === 0) {
        throw new Error("Enter a quantity other than zero for every item.");
      }
      if (input.type !== "adjust" && quantity <= 0) {
        throw new Error("Enter a quantity greater than zero for every item.");
      }
      if (input.type === "out" && quantity > item.quantity) {
        throw new Error(`${item.name}: only ${item.quantity} ${item.unit} available.`);
      }
      if (input.type === "adjust" && !input.reason?.trim()) {
        throw new Error("Enter a reason for every stock adjustment.");
      }
      if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) {
        throw new Error("Enter a valid unit price for every item.");
      }
      const delta =
        input.type === "out" ? -quantity : input.type === "in" ? quantity : quantity;
      if (item.quantity + delta < 0) {
        throw new Error(`${item.name}: this movement would reduce stock below zero.`);
      }
      const unitCost = input.type === "in" ? input.unitPrice : item.costPrice;
      const unitPrice = input.type === "out" ? input.unitPrice : input.type === "in" ? input.unitPrice : item.costPrice;
      const nextCost =
        input.type === "in" ? weightedAverageCost(item.quantity, item.costPrice, quantity, input.unitPrice) : item.costPrice;
      const updatedItem: InventoryItem = {
        ...item,
        quantity: roundQuantity(item.quantity + delta),
        costPrice: nextCost,
        updatedAt: nowIso(),
      };
      const movement: StockMovement = {
        id: crypto.randomUUID(),
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        type: input.type,
        quantity: input.type === "adjust" ? quantity : Math.abs(quantity),
        unitCost,
        unitPrice,
        total: lineTotalMinor(Math.abs(quantity), input.type === "out" ? unitPrice : unitCost),
        counterparty: input.counterparty.trim(),
        reference: input.reference.trim(),
        date: input.date,
        userId: actor.id,
        userName: actor.displayName,
        createdAt: nowIso(),
      };
      if (input.reason?.trim()) movement.reason = input.reason.trim();
      await db.items.put(updatedItem);
      await db.movements.add(movement);
      await db.audit.add(
        makeAudit(
          actor.id,
          actor.displayName,
          input.type === "in" ? "Stock received" : input.type === "out" ? "Stock issued" : "Stock adjusted",
          "movement",
          movement.id,
          `${quantity} ${item.unit} of ${item.name}`,
        ),
      );
      recorded.push(movement);
    }
    return recorded;
  });
  persistSnapshot();
  return recorded;
}

export async function voidStockMovement(
  movementId: string,
  actor: Pick<LocalUser, "id" | "displayName" | "role">,
): Promise<void> {
  if (actor.role !== "admin") throw new Error("Only an administrator can void a posted document.");
  const db = getDatabase();
  await db.transaction("rw", [db.items, db.movements, db.audit], async () => {
    const movement = await db.movements.get(movementId);
    if (!movement) throw new Error("The transaction could not be found.");
    if (movement.voided) throw new Error("This transaction has already been voided.");
    const item = await db.items.get(movement.itemId);
    if (!item) throw new Error("The related item could not be found.");
    const originalDelta =
      movement.type === "out" ? -Math.abs(movement.quantity) : movement.type === "in" ? Math.abs(movement.quantity) : movement.quantity;
    const reversalQty = -originalDelta;
    const nextQty = roundQuantity(item.quantity + reversalQty);
    if (nextQty < 0) throw new Error("Voiding this transaction would reduce stock below zero.");
    const reversal: StockMovement = {
      id: crypto.randomUUID(),
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      type: movement.type,
      quantity: movement.type === "adjust" ? reversalQty : Math.abs(reversalQty),
      unitCost: movement.unitCost,
      unitPrice: movement.unitPrice,
      total: movement.total,
      counterparty: movement.counterparty,
      reference: `VOID-${movement.reference || movement.id.slice(0, 8)}`,
      date: nowIso(),
      userId: actor.id,
      userName: actor.displayName,
      createdAt: nowIso(),
      reason: "Reversal of voided document",
      voidOf: movement.id,
    };
    await db.movements.put({ ...movement, voided: true });
    await db.movements.add(reversal);
    await db.items.put({ ...item, quantity: nextQty, updatedAt: nowIso() });
    await db.audit.add(makeAudit(actor.id, actor.displayName, "Transaction voided", "movement", movement.id, item.name));
  });
  persistSnapshot();
}

export async function recalculateStockFromLedger(
  actor: Pick<LocalUser, "id" | "displayName" | "role">,
): Promise<number> {
  if (actor.role !== "admin") throw new Error("Only an administrator can recalculate stock.");
  const db = getDatabase();
  const repaired = await db.transaction("rw", [db.items, db.movements, db.audit], async () => {
    const items = await db.items.toArray();
    const movements = await db.movements.toArray();
    let repairedCount = 0;
    for (const item of items) {
      const expected = roundQuantity(ledgerQuantity(item, movements));
      if (expected !== roundQuantity(item.quantity)) {
        await db.items.put({ ...item, quantity: expected < 0 ? 0 : expected, updatedAt: nowIso() });
        repairedCount += 1;
      }
    }
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, "Stock recalculated", "database", "ledger", `${repairedCount} item(s) repaired.`),
    );
    return repairedCount;
  });
  persistSnapshot();
  return repaired;
}

export async function createLocalWorker(
  displayName: string,
  username: string,
  temporaryPassword: string,
  actor: Pick<LocalUser, "id" | "displayName" | "role">,
): Promise<void> {
  if (actor.role !== "admin") throw new Error("Only an administrator can add users.");
  const db = getDatabase();
  const normalizedUsername = username.trim().toLocaleLowerCase();
  if (!displayName.trim() || !normalizedUsername || temporaryPassword.length < 8) {
    throw new Error("Enter a name, username, and a temporary password of at least eight characters.");
  }
  const credentials = await hashPassword(temporaryPassword);
  await db.transaction("rw", [db.users, db.audit], async () => {
    if (await db.users.where("username").equals(normalizedUsername).first()) {
      throw new Error("That username is already in use.");
    }
    const id = crypto.randomUUID();
    const worker: LocalUser = {
      id,
      username: normalizedUsername,
      displayName: displayName.trim(),
      role: "worker",
      passwordHash: credentials.hash,
      passwordSalt: credentials.salt,
      active: true,
      mustChangePassword: true,
      createdAt: nowIso(),
    };
    await db.users.add(worker);
    await db.audit.add(makeAudit(actor.id, actor.displayName, "Worker added", "user", id, worker.username));
  });
  persistSnapshot();
}

export async function setLocalUserActive(
  userId: string,
  active: boolean,
  actor: Pick<LocalUser, "id" | "displayName" | "role">,
): Promise<void> {
  if (actor.role !== "admin") throw new Error("Only an administrator can change user access.");
  const db = getDatabase();
  const user = await db.users.get(userId);
  if (!user || user.role === "admin") throw new Error("This account cannot be changed here.");
  await db.transaction("rw", [db.users, db.audit], async () => {
    await db.users.put({ ...user, active });
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, active ? "Worker enabled" : "Worker disabled", "user", user.id, user.username),
    );
  });
  persistSnapshot();
}

export async function saveAppSettings(
  settings: AppSettings,
  actor: Pick<LocalUser, "id" | "displayName" | "role">,
): Promise<void> {
  if (actor.role !== "admin") throw new Error("Only an administrator can change settings.");
  const db = getDatabase();
  await db.transaction("rw", [db.settings, db.audit], async () => {
    await db.settings.put(settings);
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, "Settings updated", "settings", settings.id, "Store settings saved."),
    );
  });
  persistSnapshot();
}

export async function createOwnerMessage(
  title: string,
  message: string,
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<OwnerMessage> {
  const db = getDatabase();
  const record: OwnerMessage = {
    id: crypto.randomUUID(),
    title,
    message,
    status: "pending",
    createdAt: nowIso(),
    createdBy: actor.id,
    createdByName: actor.displayName,
  };
  await db.transaction("rw", [db.messages, db.audit], async () => {
    await db.messages.add(record);
    await db.audit.add(makeAudit(actor.id, actor.displayName, "Owner message queued", "message", record.id, title));
  });
  persistSnapshot();
  return record;
}

export async function setOwnerMessageStatus(
  messageId: string,
  status: OwnerMessage["status"],
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  const db = getDatabase();
  const message = await db.messages.get(messageId);
  if (!message) throw new Error("The message could not be found.");
  const updated: OwnerMessage = { ...message, status };
  if (status === "sent") updated.sentAt = nowIso();
  await db.transaction("rw", [db.messages, db.audit], async () => {
    await db.messages.put(updated);
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, "Owner message updated", "message", messageId, status),
    );
  });
  persistSnapshot();
}

export async function exportLocalBackup(): Promise<BackupFile> {
  const data = await loadLocalStore();
  return { app: "HardwarePro", version: 1, exportedAt: nowIso(), data };
}

export async function importLocalBackup(value: unknown): Promise<void> {
  if (!value || typeof value !== "object") throw new Error("The backup file is not valid.");
  const backup = value as Partial<BackupFile>;
  const data = backup.data;
  if (
    backup.app !== "HardwarePro" ||
    backup.version !== 1 ||
    !data ||
    !Array.isArray(data.items) ||
    !Array.isArray(data.users) ||
    !Array.isArray(data.movements) ||
    !Array.isArray(data.audit) ||
    !Array.isArray(data.messages) ||
    !data.settings
  ) {
    throw new Error("This backup is not a valid HardwarePro backup.");
  }
  await replaceLocalStore(data);
}

export async function replaceLocalStore(data: LocalStoreData): Promise<void> {
  const db = getDatabase();
  await db.transaction(
    "rw",
    [db.items, db.users, db.movements, db.audit, db.messages, db.settings, db.importedDocuments],
    async () => {
      await Promise.all([
        db.items.clear(),
        db.users.clear(),
        db.movements.clear(),
        db.audit.clear(),
        db.messages.clear(),
        db.settings.clear(),
        db.importedDocuments.clear(),
      ]);
      await Promise.all([
        db.items.bulkPut(data.items),
        db.users.bulkPut(data.users),
        db.movements.bulkPut(data.movements),
        db.audit.bulkPut(data.audit),
        db.messages.bulkPut(data.messages),
        db.settings.put(mergeSettings(data.settings)),
        data.importedDocuments ? db.importedDocuments.bulkPut(data.importedDocuments) : Promise.resolve(),
      ]);
    },
  );
  persistSnapshot();
}

export async function exportWorkerEntries(userId: string): Promise<ExchangeFile> {
  const data = await loadLocalStore();
  const since = data.settings.lastEntriesExportAt;
  const movements = data.movements.filter((movement) => movement.userId === userId && (!since || movement.createdAt > since));
  const itemIds = new Set(movements.map((movement) => movement.itemId));
  const items = data.items.filter((item) => itemIds.has(item.id));
  const payload = { items, movements };
  const checksum = await sha256Hex(JSON.stringify(payload));
  return {
    app: "HardwarePro",
    kind: "entries",
    version: 1,
    exportedAt: nowIso(),
    checksum,
    items,
    movements,
  };
}

export async function markEntriesExported(
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  const db = getDatabase();
  const settings = mergeSettings(await db.settings.get("main"));
  await db.settings.put({ ...settings, lastEntriesExportAt: nowIso() });
  await db.audit.add(makeAudit(actor.id, actor.displayName, "Entries exported", "database", "export", "Worker entries exported."));
  persistSnapshot();
}

async function parseExchangeFile(value: unknown): Promise<ExchangeFile> {
  if (!value || typeof value !== "object") throw new Error("The import file is not valid.");
  const file = value as Partial<ExchangeFile>;
  if (file.app !== "HardwarePro" || file.kind !== "entries" || file.version !== 1 || !Array.isArray(file.movements) || !Array.isArray(file.items)) {
    throw new Error("This file is not a valid HardwarePro entries package.");
  }
  const checksum = await sha256Hex(JSON.stringify({ items: file.items, movements: file.movements }));
  if (file.checksum !== checksum) throw new Error("The file checksum does not match. The package may be damaged.");
  return file as ExchangeFile;
}

export async function previewWorkerEntries(value: unknown): Promise<WorkerImportPreview> {
  const file = await parseExchangeFile(value);
  const db = getDatabase();
  const newItems: InventoryItem[] = [];
  const conflicts: WorkerImportPreview["conflicts"] = [];
  let alreadyImported = 0;
  for (const incomingItem of file.items) {
    const existing = await db.items.get(incomingItem.id);
    if (existing) continue;
    const skuHit = await db.items.where("sku").equals(incomingItem.sku).first();
    const barcodeHit = incomingItem.barcode ? await db.items.where("barcode").equals(incomingItem.barcode).first() : undefined;
    const conflict = skuHit ?? barcodeHit;
    if (conflict) conflicts.push({ incoming: incomingItem, existing: conflict });
    else newItems.push(incomingItem);
  }
  for (const movement of file.movements) {
    if ((await db.importedDocuments.get(movement.id)) || (await db.movements.get(movement.id))) alreadyImported += 1;
  }
  return {
    file,
    newItems,
    conflicts,
    movements: file.movements,
    alreadyImported,
    receivedQty: file.movements.filter((movement) => movement.type === "in").reduce((sum, movement) => sum + movement.quantity, 0),
    soldQty: file.movements.filter((movement) => movement.type === "out").reduce((sum, movement) => sum + movement.quantity, 0),
  };
}

export async function importWorkerEntries(
  value: unknown,
  actor: Pick<LocalUser, "id" | "displayName" | "role">,
  resolutions: Record<string, string> = {},
): Promise<{ imported: number; skipped: number }> {
  if (actor.role !== "admin") throw new Error("Only an administrator can import entries.");
  const file = await parseExchangeFile(value);
  const db = getDatabase();
  const result = await db.transaction("rw", [db.items, db.movements, db.importedDocuments, db.audit], async () => {
    let imported = 0;
    let skipped = 0;
    const itemMap = new Map<string, string>();
    for (const incomingItem of file.items) {
      const existing = await db.items.get(incomingItem.id);
      if (existing) {
        itemMap.set(incomingItem.id, existing.id);
        continue;
      }
      const mapped = resolutions[incomingItem.id];
      if (mapped) {
        itemMap.set(incomingItem.id, mapped);
        continue;
      }
      const skuHit = await db.items.where("sku").equals(incomingItem.sku).first();
      const barcodeHit = incomingItem.barcode ? await db.items.where("barcode").equals(incomingItem.barcode).first() : undefined;
      if (skuHit || barcodeHit) {
        await db.audit.add(
          makeAudit(actor.id, actor.displayName, "Item conflict skipped", "item", incomingItem.id, incomingItem.name),
        );
        continue;
      }
      await db.items.put(incomingItem);
      itemMap.set(incomingItem.id, incomingItem.id);
    }
    for (const movement of file.movements) {
      if (await db.importedDocuments.get(movement.id)) {
        skipped += 1;
        continue;
      }
      if (await db.movements.get(movement.id)) {
        await db.importedDocuments.put({ id: movement.id, importedAt: nowIso(), source: "hwp" });
        skipped += 1;
        continue;
      }
      const mappedId = itemMap.get(movement.itemId) ?? movement.itemId;
      const item = await db.items.get(mappedId);
      if (!item) {
        skipped += 1;
        continue;
      }
      const applied = { ...movement, itemId: item.id, itemName: item.name, sku: item.sku };
      const delta =
        applied.type === "out"
          ? -Math.abs(applied.quantity)
          : applied.type === "in"
            ? Math.abs(applied.quantity)
            : applied.quantity;
      const nextQty = roundQuantity(item.quantity + delta);
      if (nextQty < 0) throw new Error(`Import would reduce ${item.name} below available stock.`);
      await db.movements.put(applied);
      await db.items.put({ ...item, quantity: nextQty, updatedAt: nowIso() });
      await db.importedDocuments.put({ id: movement.id, importedAt: nowIso(), source: "hwp" });
      imported += 1;
    }
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, "Entries imported", "database", "import", `${imported} imported, ${skipped} skipped.`),
    );
    return { imported, skipped };
  });
  persistSnapshot();
  return result;
}

export async function clearDemoMovements(actor: Pick<LocalUser, "id" | "displayName" | "role">): Promise<void> {
  if (actor.role !== "admin") throw new Error("Only an administrator can clear demonstration data.");
  const db = getDatabase();
  await db.transaction("rw", [db.items, db.movements, db.audit], async () => {
    await db.movements.clear();
    const items = await db.items.toArray();
    for (const item of items) {
      await db.items.put({ ...item, quantity: roundQuantity(item.openingQuantity), updatedAt: nowIso() });
    }
    await db.audit.add(
      makeAudit(
        actor.id,
        actor.displayName,
        "Demonstration transactions cleared",
        "database",
        "demo",
        "Movement history cleared and quantities restored to opening stock.",
      ),
    );
  });
  persistSnapshot();
}

export async function findItemByBarcode(barcode: string): Promise<InventoryItem | undefined> {
  return getDatabase().items.where("barcode").equals(barcode.trim()).first();
}

export async function resetHardwareDatabaseForTests(): Promise<void> {
  if (database) {
    database.close();
    database = undefined;
  }
  await Dexie.delete("hardwarepro-device-store");
}
