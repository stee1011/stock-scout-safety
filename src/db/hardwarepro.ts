import Dexie, { type Table } from "dexie";

import { hashPassword } from "@/lib/local-auth";
import type {
  AppSettings,
  BackupFile,
  InventoryItem,
  LocalStoreData,
  LocalUser,
  MovementInput,
  OwnerMessage,
  StockMovement,
  AuditEntry,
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
  }
}

let database: HardwareDatabase | undefined;

function getDatabase(): HardwareDatabase {
  if (!database) database = new HardwareDatabase();
  return database;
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

const defaultSettings: AppSettings = {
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
};

async function seedInitialData(db: HardwareDatabase): Promise<void> {
  const timestamp = nowIso();
  const initialPassword = await hashPassword("Admin@123");
  const items: InventoryItem[] = [
    {
      id: "item-hammer",
      name: "Claw hammer, 16 oz",
      sku: "HWP-0001",
      barcode: "HP100100001",
      category: "Tools",
      unit: "pieces",
      costPrice: 740,
      sellingPrice: 1050,
      quantity: 24,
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
      costPrice: 690,
      sellingPrice: 850,
      quantity: 42,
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
      costPrice: 380,
      sellingPrice: 520,
      quantity: 6,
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
      costPrice: 420,
      sellingPrice: 580,
      quantity: 120,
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
      costPrice: 320,
      sellingPrice: 450,
      quantity: 0,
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
    passwordHash: initialPassword.hash,
    passwordSalt: initialPassword.salt,
    active: true,
    mustChangePassword: true,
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
      unitPrice: 690,
      total: 34500,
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
      unitPrice: 1050,
      total: 4200,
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
    [db.items, db.users, db.movements, db.audit, db.messages, db.settings, db.schemaVersions],
    async () => {
      await db.items.bulkAdd(items);
      await db.users.add(admin);
      await db.movements.bulkAdd(sampleMovements);
      await db.settings.add(defaultSettings);
      await db.audit.add(
        makeAudit("user-admin", "Store Administrator", "Seeded", "database", "initial", "Initial demonstration inventory created."),
      );
      await db.schemaVersions.add({ version: 1, appliedAt: timestamp });
    },
  );
}

export async function initializeLocalStore(): Promise<void> {
  const db = getDatabase();
  await db.open();
  if ((await db.users.count()) === 0) {
    await seedInitialData(db);
  }
  if (!(await db.settings.get("main"))) await db.settings.put(defaultSettings);
}

export async function loadLocalStore(): Promise<LocalStoreData> {
  const db = getDatabase();
  const [items, users, movements, audit, messages, settings] = await Promise.all([
    db.items.toArray(),
    db.users.toArray(),
    db.movements.toArray(),
    db.audit.toArray(),
    db.messages.toArray(),
    db.settings.get("main"),
  ]);
  return {
    items: items.sort((a, b) => a.name.localeCompare(b.name)),
    users: users.sort((a, b) => a.displayName.localeCompare(b.displayName)),
    movements: movements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    audit: audit.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    messages: messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    settings: settings ?? defaultSettings,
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
  return updated;
}

export async function saveInventoryItem(
  input: Omit<InventoryItem, "id" | "createdAt" | "updatedAt" | "archived" | "sku"> & {
    id?: string;
    sku?: string;
  },
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  const db = getDatabase();
  await db.transaction("rw", [db.items, db.audit], async () => {
    const activeItems = await db.items.filter((item) => !item.archived).toArray();
    const duplicate = activeItems.find((item) => {
      if (item.id === input.id) return false;
      return (
        item.name.trim().toLocaleLowerCase() === input.name.trim().toLocaleLowerCase() ||
        item.sku.trim().toLocaleLowerCase() === (input.sku ?? "").trim().toLocaleLowerCase() ||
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
    const { id: _inputId, ...itemFields } = input;
    const item: InventoryItem = {
      ...itemFields,
      sku,
      id: input.id ?? crypto.randomUUID(),
      createdAt: previous?.createdAt ?? timestamp,
      updatedAt: timestamp,
      archived: previous?.archived ?? false,
    };
    await db.items.put(item);
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, previous ? "Item updated" : "Item added", "item", item.id, item.name),
    );
  });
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
}

export async function recordStockMovements(
  inputs: MovementInput[],
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  if (inputs.length === 0) throw new Error("Add at least one item before saving.");
  const db = getDatabase();
  await db.transaction("rw", [db.items, db.movements, db.audit], async () => {
    const changes: Array<{ item: InventoryItem; movement: StockMovement }> = [];
    for (const input of inputs) {
      const item = await db.items.get(input.itemId);
      if (!item || item.archived) throw new Error("One of the selected items is no longer available.");
      if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
        throw new Error("Enter a quantity greater than zero for every item.");
      }
      if (input.type === "out" && input.quantity > item.quantity) {
        throw new Error(`${item.name}: only ${item.quantity} ${item.unit} available.`);
      }
      if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) {
        throw new Error("Enter a valid unit price for every item.");
      }
      const quantity = input.type === "in" ? item.quantity + input.quantity : item.quantity - input.quantity;
      const updatedItem = { ...item, quantity, updatedAt: nowIso() };
      const movement: StockMovement = {
        id: crypto.randomUUID(),
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        type: input.type,
        quantity: input.quantity,
        unitPrice: input.unitPrice,
        total: input.quantity * input.unitPrice,
        counterparty: input.counterparty.trim(),
        reference: input.reference.trim(),
        date: input.date,
        userId: actor.id,
        userName: actor.displayName,
        createdAt: nowIso(),
      };
      changes.push({ item: updatedItem, movement });
    }
    for (const change of changes) {
      await db.items.put(change.item);
      await db.movements.add(change.movement);
      await db.audit.add(
        makeAudit(
          actor.id,
          actor.displayName,
          change.movement.type === "in" ? "Stock received" : "Stock issued",
          "movement",
          change.movement.id,
          `${change.movement.quantity} ${change.item.unit} of ${change.item.name}`,
        ),
      );
    }
  });
}

export async function createLocalWorker(
  displayName: string,
  username: string,
  temporaryPassword: string,
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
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
}

export async function setLocalUserActive(
  userId: string,
  active: boolean,
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  const db = getDatabase();
  const user = await db.users.get(userId);
  if (!user || user.role === "admin") throw new Error("This account cannot be changed here.");
  await db.transaction("rw", [db.users, db.audit], async () => {
    await db.users.put({ ...user, active });
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, active ? "Worker enabled" : "Worker disabled", "user", user.id, user.username),
    );
  });
}

export async function saveAppSettings(
  settings: AppSettings,
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  const db = getDatabase();
  await db.transaction("rw", [db.settings, db.audit], async () => {
    await db.settings.put(settings);
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, "Settings updated", "settings", settings.id, "Store settings saved."),
    );
  });
}

export async function createOwnerMessage(
  title: string,
  message: string,
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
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
}

export async function setOwnerMessageStatus(
  messageId: string,
  status: OwnerMessage["status"],
  actor: Pick<LocalUser, "id" | "displayName">,
): Promise<void> {
  const db = getDatabase();
  const message = await db.messages.get(messageId);
  if (!message) throw new Error("The message could not be found.");
  await db.transaction("rw", [db.messages, db.audit], async () => {
    await db.messages.put({ ...message, status });
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, "Owner message updated", "message", messageId, status),
    );
  });
}

export async function exportLocalBackup(): Promise<BackupFile> {
  const data = await loadLocalStore();
  return { app: "HardwarePro", version: 1, exportedAt: nowIso(), data };
}

export async function importLocalBackup(value: unknown): Promise<void> {
  if (!value || typeof value !== "object") throw new Error("The backup file is not valid.");
  const backup = value as Partial<BackupFile>;
  if (
    backup.app !== "HardwarePro" ||
    backup.version !== 1 ||
    !backup.data ||
    !Array.isArray(backup.data.items) ||
    !Array.isArray(backup.data.users) ||
    !Array.isArray(backup.data.movements) ||
    !Array.isArray(backup.data.audit) ||
    !Array.isArray(backup.data.messages) ||
    !backup.data.settings
  ) {
    throw new Error("This backup is not a valid HardwarePro backup.");
  }
  const db = getDatabase();
  await db.transaction("rw", [db.items, db.users, db.movements, db.audit, db.messages, db.settings], async () => {
    await Promise.all([
      db.items.clear(),
      db.users.clear(),
      db.movements.clear(),
      db.audit.clear(),
      db.messages.clear(),
      db.settings.clear(),
    ]);
    await Promise.all([
      db.items.bulkPut(backup.data.items),
      db.users.bulkPut(backup.data.users),
      db.movements.bulkPut(backup.data.movements),
      db.audit.bulkPut(backup.data.audit),
      db.messages.bulkPut(backup.data.messages),
      db.settings.put(backup.data.settings),
    ]);
  });
}

export async function clearDemoMovements(actor: Pick<LocalUser, "id" | "displayName">): Promise<void> {
  const db = getDatabase();
  await db.transaction("rw", [db.movements, db.audit], async () => {
    await db.movements.clear();
    await db.audit.add(
      makeAudit(actor.id, actor.displayName, "Demonstration transactions cleared", "database", "demo", "Movement history cleared."),
    );
  });
}