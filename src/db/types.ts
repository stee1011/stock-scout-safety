export type UserRole = "admin" | "worker";

export type ItemCategory =
  | "Tools"
  | "Cement and Concrete"
  | "Nails and Fasteners"
  | "Paint"
  | "Plumbing"
  | "Electrical"
  | "Timber"
  | "Roofing"
  | "Other"
  | string;

export type ItemUnit = "pieces" | "bags" | "kg" | "litres" | "boxes" | "metres";

export type MovementType = "in" | "out" | "adjust";

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  category: ItemCategory;
  unit: ItemUnit;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  openingQuantity: number;
  reorderLevel: number;
  supplier: string;
  shelfLocation: string;
  notes: string;
  photo?: string;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
}

export interface LocalUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  passwordSalt: string;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  type: MovementType;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  total: number;
  counterparty: string;
  reference: string;
  date: string;
  userId: string;
  userName: string;
  createdAt: string;
  reason?: string;
  voided?: boolean;
  voidOf?: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  actorId: string;
  actorName: string;
  details: string;
  createdAt: string;
}

export interface OwnerMessage {
  id: string;
  title: string;
  message: string;
  status: "pending" | "opened" | "sent";
  createdAt: string;
  createdBy: string;
  createdByName: string;
  sentAt?: string;
}

export interface ImportedDocument {
  id: string;
  importedAt: string;
  source: string;
}

export interface AppSettings {
  id: "main";
  companyName: string;
  ownerPhone: string;
  currency: string;
  categories: string[];
  darkMode: boolean;
  alertsEnabled: true | false;
  lastBackupAt: string;
  lastEntriesExportAt: string;
  largeSaleThreshold: number;
  alertLowStock: boolean;
  alertOutOfStock: boolean;
  alertLargeSale: boolean;
  alertDailySummary: boolean;
  alertWeeklySummary: boolean;
}

export interface LocalStoreData {
  items: InventoryItem[];
  users: LocalUser[];
  movements: StockMovement[];
  audit: AuditEntry[];
  messages: OwnerMessage[];
  settings: AppSettings;
  importedDocuments: ImportedDocument[];
}

export interface MovementInput {
  itemId: string;
  type: MovementType;
  quantity: number;
  unitPrice: number;
  counterparty: string;
  reference: string;
  date: string;
  reason?: string;
}

export type AppSection =
  | "dashboard"
  | "inventory"
  | "stock-in"
  | "stock-out"
  | "adjustments"
  | "transactions"
  | "reports"
  | "messages"
  | "notifications"
  | "labels"
  | "users"
  | "audit"
  | "exchange"
  | "settings"
  | "scan"
  | "item";

export interface BackupFile {
  app: "HardwarePro";
  version: 1;
  exportedAt: string;
  data: LocalStoreData;
}

export interface ExchangeFile {
  app: "HardwarePro";
  kind: "entries";
  version: 1;
  exportedAt: string;
  checksum: string;
  items: InventoryItem[];
  movements: StockMovement[];
}

export interface ItemConflict {
  incoming: InventoryItem;
  existing: InventoryItem;
}

export interface WorkerImportPreview {
  file: ExchangeFile;
  newItems: InventoryItem[];
  conflicts: ItemConflict[];
  movements: StockMovement[];
  alreadyImported: number;
  receivedQty: number;
  soldQty: number;
}
