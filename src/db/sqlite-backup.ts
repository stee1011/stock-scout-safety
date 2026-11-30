import Dexie, { type Table } from "dexie";
import initSqlJs from "sql.js";
import type { Database as SqlDatabase } from "sql.js";

import type { BackupFile, LocalStoreData } from "@/db/types";
import { sha256Hex } from "@/lib/checksum";

import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";

interface PersistentFileHandle extends FileSystemFileHandle {
  queryPermission: (descriptor: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission: (descriptor: { mode: "readwrite" }) => Promise<PermissionState>;
}

interface SaveFilePickerOptions {
  suggestedName: string;
  types: Array<{
    description: string;
    accept: Record<string, string[]>;
  }>;
}

declare global {
  interface Window {
    showSaveFilePicker?: (options: SaveFilePickerOptions) => Promise<PersistentFileHandle>;
  }
}

interface BackupHandleRecord {
  id: "main";
  handle: PersistentFileHandle;
  lastSavedAt?: string;
}

class SqliteBackupDatabase extends Dexie {
  declare handles: Table<BackupHandleRecord, string>;

  constructor() {
    super("hardwarepro-sqlite-backup-config");
    this.version(1).stores({ handles: "id" });
  }
}

export interface SqliteBackupStatus {
  enabled: boolean;
  state: "disabled" | "ready" | "saving" | "saved" | "error";
  fileName?: string;
  lastSavedAt?: string;
  error?: string;
}

const backupTables = [
  ["items", "items"],
  ["users", "users"],
  ["movements", "movements"],
  ["audit", "audit"],
  ["messages", "messages"],
  ["settings", "settings"],
  ["imported_documents", "importedDocuments"],
] as const;

let configDatabase: SqliteBackupDatabase | undefined;
let sqlPromise: ReturnType<typeof initSqlJs> | undefined;
let loadData: (() => Promise<LocalStoreData>) | undefined;
let currentRecord: BackupHandleRecord | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let flushPromise: Promise<void> | undefined;
let writeRequested = false;
let generation = 0;
let status: SqliteBackupStatus = { enabled: false, state: "disabled" };
const statusListeners = new Set<(next: SqliteBackupStatus) => void>();

function getConfigDatabase(): SqliteBackupDatabase {
  if (!configDatabase) configDatabase = new SqliteBackupDatabase();
  return configDatabase;
}

function getSql(): ReturnType<typeof initSqlJs> {
  if (!sqlPromise) {
    const wasmLocation =
      import.meta.env.MODE === "test" && typeof process !== "undefined"
        ? `${process.cwd()}/node_modules/sql.js/dist/sql-wasm.wasm`
        : sqlWasmUrl;
    sqlPromise = initSqlJs({ locateFile: () => wasmLocation });
  }
  return sqlPromise;
}

function publish(next: SqliteBackupStatus): void {
  status = next;
  for (const listener of statusListeners) listener(next);
}

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : "The SQLite backup could not be written.";
}

function canonicalData(data: LocalStoreData): LocalStoreData {
  return {
    ...data,
    items: [...data.items].sort((a, b) => a.id.localeCompare(b.id)),
    users: [...data.users].sort((a, b) => a.id.localeCompare(b.id)),
    movements: [...data.movements].sort((a, b) => a.id.localeCompare(b.id)),
    audit: [...data.audit].sort((a, b) => a.id.localeCompare(b.id)),
    messages: [...data.messages].sort((a, b) => a.id.localeCompare(b.id)),
    importedDocuments: [...data.importedDocuments].sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function recordsForTable(
  data: LocalStoreData,
  property: (typeof backupTables)[number][1],
): Array<{ id: string }> {
  switch (property) {
    case "items":
      return data.items;
    case "users":
      return data.users;
    case "movements":
      return data.movements;
    case "audit":
      return data.audit;
    case "messages":
      return data.messages;
    case "settings":
      return [data.settings];
    case "importedDocuments":
      return data.importedDocuments;
  }
}

function createBackupDatabase(
  database: SqlDatabase,
  data: LocalStoreData,
  exportedAt: string,
  checksum: string,
): void {
  database.run(
    "CREATE TABLE IF NOT EXISTS backup_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  );
  for (const [table] of backupTables) {
    if (table === "items") {
      database.run(`
        CREATE TABLE IF NOT EXISTS items (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          sku TEXT NOT NULL,
          quantity REAL NOT NULL,
          price INTEGER NOT NULL,
          cost_price INTEGER NOT NULL,
          barcode TEXT,
          category TEXT NOT NULL,
          unit TEXT NOT NULL,
          opening_quantity REAL NOT NULL,
          reorder_level REAL NOT NULL,
          supplier TEXT NOT NULL,
          shelf_location TEXT NOT NULL,
          notes TEXT NOT NULL,
          photo TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          archived INTEGER NOT NULL,
          payload TEXT NOT NULL
        )
      `);
    } else {
      database.run(
        `CREATE TABLE IF NOT EXISTS "${table}" (id TEXT PRIMARY KEY, payload TEXT NOT NULL)`,
      );
    }
  }
  database.run("BEGIN IMMEDIATE");
  try {
    database.run("DELETE FROM backup_meta");
    database.run("DELETE FROM items");
    database.run("DELETE FROM users");
    database.run("DELETE FROM movements");
    database.run("DELETE FROM audit");
    database.run("DELETE FROM messages");
    database.run("DELETE FROM settings");
    database.run("DELETE FROM imported_documents");

    const metadata = database.prepare("INSERT INTO backup_meta (key, value) VALUES (?, ?)");
    for (const [key, value] of [
      ["app", "HardwarePro"],
      ["format_version", "2"],
      ["exported_at", exportedAt],
      ["data_checksum", checksum],
    ] as const) {
      metadata.run([key, value]);
    }
    metadata.free();

    for (const [table, property] of backupTables) {
      if (property === "items") {
        const statement = database.prepare(`
          INSERT INTO items (
            id, name, sku, quantity, price, cost_price, barcode, category, unit,
            opening_quantity, reorder_level, supplier, shelf_location, notes, photo,
            created_at, updated_at, archived, payload
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const item of data.items) {
          statement.run([
            item.id,
            item.name,
            item.sku,
            item.quantity,
            item.sellingPrice,
            item.costPrice,
            item.barcode ?? null,
            item.category,
            item.unit,
            item.openingQuantity,
            item.reorderLevel,
            item.supplier,
            item.shelfLocation,
            item.notes,
            item.photo ?? null,
            item.createdAt,
            item.updatedAt,
            item.archived ? 1 : 0,
            JSON.stringify(item),
          ]);
        }
        statement.free();
        continue;
      }
      const statement = database.prepare(`INSERT INTO "${table}" (id, payload) VALUES (?, ?)`);
      for (const record of recordsForTable(data, property)) {
        statement.run([record.id, JSON.stringify(record)]);
      }
      statement.free();
    }
    database.run("COMMIT");
  } catch (caught) {
    database.run("ROLLBACK");
    throw caught;
  }
}

export async function serializeSqliteBackupData(data: LocalStoreData): Promise<Uint8Array> {
  const SQL = await getSql();
  const database = new SQL.Database();
  try {
    const exportedAt = new Date().toISOString();
    const canonical = canonicalData(data);
    const checksum = await sha256Hex(JSON.stringify(canonical));
    createBackupDatabase(database, canonical, exportedAt, checksum);
    return database.export();
  } finally {
    database.close();
  }
}

function scheduleWrite(): void {
  const loader = loadData;
  if (!currentRecord || !loader) return;
  if (timer) clearTimeout(timer);
  publish({
    enabled: true,
    state: "saving",
    fileName: currentRecord.handle.name,
    ...(currentRecord.lastSavedAt ? { lastSavedAt: currentRecord.lastSavedAt } : {}),
  });
  timer = setTimeout(() => {
    timer = undefined;
    void flushSqliteBackup();
  }, 150);
}

export function queueSqliteBackup(): void {
  scheduleWrite();
}

export async function initializeSqliteBackup(loader: () => Promise<LocalStoreData>): Promise<void> {
  loadData = loader;
  try {
    currentRecord = await getConfigDatabase().handles.get("main");
    if (!currentRecord) {
      publish({ enabled: false, state: "disabled" });
      return;
    }
    publish({
      enabled: true,
      state: "ready",
      fileName: currentRecord.handle.name,
      ...(currentRecord.lastSavedAt ? { lastSavedAt: currentRecord.lastSavedAt } : {}),
    });
    scheduleWrite();
  } catch (caught) {
    publish({ enabled: false, state: "error", error: errorText(caught) });
  }
}

export function getSqliteBackupStatus(): SqliteBackupStatus {
  return status;
}

export function subscribeSqliteBackupStatus(
  listener: (next: SqliteBackupStatus) => void,
): () => void {
  statusListeners.add(listener);
  listener(status);
  return () => statusListeners.delete(listener);
}

export function supportsSqliteFileBackup(): boolean {
  return typeof window !== "undefined" && typeof window.showSaveFilePicker === "function";
}

export async function enableSqliteBackup(loader: () => Promise<LocalStoreData>): Promise<void> {
  loadData = loader;
  if (!window.showSaveFilePicker) {
    throw new Error(
      "Automatic SQLite file backups require a browser with local file access, such as Chrome or Edge.",
    );
  }

  const handle = await window.showSaveFilePicker({
    suggestedName: "hardwarepro-backup.sqlite3",
    types: [
      {
        description: "SQLite database",
        accept: { "application/vnd.sqlite3": [".sqlite3", ".sqlite", ".db"] },
      },
    ],
  });
  const permission = await handle.requestPermission({ mode: "readwrite" });
  if (permission !== "granted") {
    throw new Error("Write permission was not granted for the SQLite backup file.");
  }

  currentRecord = { id: "main", handle };
  generation += 1;
  await getConfigDatabase().handles.put(currentRecord);
  publish({ enabled: true, state: "saving", fileName: handle.name });
  await flushSqliteBackup();
  if (status.state === "error")
    throw new Error(status.error ?? "The SQLite backup could not be created.");
}

export async function disableSqliteBackup(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  await getConfigDatabase().handles.delete("main");
  generation += 1;
  currentRecord = undefined;
  writeRequested = false;
  publish({ enabled: false, state: "disabled" });
}

export async function flushSqliteBackup(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  const loader = loadData;
  if (!currentRecord || !loader) return;
  if (flushPromise) {
    writeRequested = true;
    await flushPromise;
    if (writeRequested && currentRecord) await flushSqliteBackup();
    return;
  }

  const activeFlush = writeBackupUntilCurrent(loader);
  flushPromise = activeFlush;
  try {
    await activeFlush;
  } finally {
    if (flushPromise === activeFlush) flushPromise = undefined;
  }
  if (writeRequested && currentRecord) await flushSqliteBackup();
}

async function writeBackupUntilCurrent(loader: () => Promise<LocalStoreData>): Promise<void> {
  do {
    writeRequested = false;
    const record: BackupHandleRecord | undefined = currentRecord;
    const writeGeneration = generation;
    if (!record) break;
    try {
      const permission = await record.handle.queryPermission({ mode: "readwrite" });
      if (permission !== "granted") {
        throw new Error("File permission expired. Reconnect the SQLite backup file from Settings.");
      }
      publish({
        enabled: true,
        state: "saving",
        fileName: record.handle.name,
        ...(record.lastSavedAt ? { lastSavedAt: record.lastSavedAt } : {}),
      });
      const data = await loader();
      const bytes = await serializeSqliteBackupData(data);
      if (writeGeneration !== generation) break;
      const fileBytes = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(fileBytes).set(bytes);
      const writable = await record.handle.createWritable();
      try {
        if (writeGeneration !== generation) {
          await writable.abort();
          break;
        }
        await writable.write(fileBytes);
        await writable.close();
      } catch (caught) {
        await writable.abort();
        throw caught;
      }
      if (writeGeneration !== generation) break;
      const lastSavedAt = new Date().toISOString();
      const updatedRecord: BackupHandleRecord = { ...record, lastSavedAt };
      currentRecord = updatedRecord;
      await getConfigDatabase().handles.put(updatedRecord);
      publish({ enabled: true, state: "saved", fileName: record.handle.name, lastSavedAt });
    } catch (caught) {
      if (writeGeneration !== generation) break;
      publish({
        enabled: true,
        state: "error",
        fileName: record.handle.name,
        ...(record.lastSavedAt ? { lastSavedAt: record.lastSavedAt } : {}),
        error: errorText(caught),
      });
    }
  } while (writeRequested);
}

export async function readSqliteBackup(file: File): Promise<BackupFile> {
  return readSqliteBackupBytes(new Uint8Array(await file.arrayBuffer()));
}

export async function readSqliteBackupBytes(bytes: Uint8Array): Promise<BackupFile> {
  const SQL = await getSql();
  const database = new SQL.Database(bytes);
  try {
    const metadata = new Map<string, string>();
    const metaStatement = database.prepare("SELECT key, value FROM backup_meta");
    while (metaStatement.step()) {
      const [key, value] = metaStatement.get();
      if (typeof key === "string" && typeof value === "string") metadata.set(key, value);
    }
    metaStatement.free();

    const formatVersion = metadata.get("format_version");
    if (metadata.get("app") !== "HardwarePro" || (formatVersion !== "1" && formatVersion !== "2")) {
      throw new Error("This is not a supported HardwarePro SQLite backup.");
    }

    const data: Partial<LocalStoreData> = {};
    for (const [table, property] of backupTables) {
      const statement = database.prepare(`SELECT payload FROM "${table}" ORDER BY id`);
      const rows: unknown[] = [];
      while (statement.step()) {
        const [payload] = statement.get();
        if (typeof payload !== "string") throw new Error(`The ${table} backup table is damaged.`);
        rows.push(JSON.parse(payload) as unknown);
      }
      statement.free();
      if (property === "settings") {
        if (rows.length !== 1)
          throw new Error("The SQLite backup does not contain valid settings.");
        data.settings = rows[0] as LocalStoreData["settings"];
      } else if (property === "importedDocuments") {
        data.importedDocuments = rows as LocalStoreData["importedDocuments"];
      } else {
        switch (property) {
          case "items":
            data.items = rows as LocalStoreData["items"];
            break;
          case "users":
            data.users = rows as LocalStoreData["users"];
            break;
          case "movements":
            data.movements = rows as LocalStoreData["movements"];
            break;
          case "audit":
            data.audit = rows as LocalStoreData["audit"];
            break;
          case "messages":
            data.messages = rows as LocalStoreData["messages"];
            break;
        }
      }
    }

    if (
      !Array.isArray(data.items) ||
      !Array.isArray(data.users) ||
      !Array.isArray(data.movements) ||
      !Array.isArray(data.audit) ||
      !Array.isArray(data.messages) ||
      !Array.isArray(data.importedDocuments) ||
      !data.settings
    ) {
      throw new Error("The SQLite backup is missing required data.");
    }
    const completeData: LocalStoreData = {
      items: data.items,
      users: data.users,
      movements: data.movements,
      audit: data.audit,
      messages: data.messages,
      settings: data.settings,
      importedDocuments: data.importedDocuments,
    };
    const checksum = await sha256Hex(JSON.stringify(canonicalData(completeData)));
    if (metadata.get("data_checksum") !== checksum) {
      throw new Error("The SQLite backup checksum does not match; the file may be damaged.");
    }
    return {
      app: "HardwarePro",
      version: 1,
      exportedAt: metadata.get("exported_at") ?? "",
      data: completeData,
    };
  } finally {
    database.close();
  }
}
