import Dexie, { type Table } from "dexie";

import type { LocalStoreData } from "@/db/types";

interface SnapshotRecord {
  id: string;
  createdAt: string;
  payload: LocalStoreData;
}

class SnapshotDatabase extends Dexie {
  declare snapshots: Table<SnapshotRecord, string>;

  constructor() {
    super("hardwarepro-snapshots");
    this.version(1).stores({
      snapshots: "id,createdAt",
    });
  }
}

let snapshotsDb: SnapshotDatabase | undefined;
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
let snapshotLoader: (() => Promise<LocalStoreData>) | null = null;
let writing = false;

function getSnapshotDatabase(): SnapshotDatabase {
  if (!snapshotsDb) snapshotsDb = new SnapshotDatabase();
  return snapshotsDb;
}

export function registerSnapshotLoader(loader: () => Promise<LocalStoreData>): void {
  snapshotLoader = loader;
}

export function queueSnapshot(): void {
  if (typeof window === "undefined") return;
  if (snapshotTimer) clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(() => {
    void saveRollingSnapshot();
  }, 750);
}

export async function flushSnapshot(): Promise<void> {
  if (snapshotTimer) {
    clearTimeout(snapshotTimer);
    snapshotTimer = undefined;
  }
  await saveRollingSnapshot();
}

export async function saveRollingSnapshot(): Promise<void> {
  if (!snapshotLoader || writing) return;
  writing = true;
  try {
    const payload = await snapshotLoader();
    const db = getSnapshotDatabase();
    const record: SnapshotRecord = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      payload,
    };
    await db.snapshots.add(record);
    const all = await db.snapshots.orderBy("createdAt").toArray();
    const extra = all.slice(0, Math.max(0, all.length - 3));
    await Promise.all(extra.map((item) => db.snapshots.delete(item.id)));
  } catch {
    /* Snapshot failure must not block business writes. */
  } finally {
    writing = false;
  }
}

export async function latestSnapshot(): Promise<SnapshotRecord | undefined> {
  const db = getSnapshotDatabase();
  const all = await db.snapshots.orderBy("createdAt").toArray();
  return all.at(-1);
}

export async function restoreLatestSnapshot(
  restore: (data: LocalStoreData) => Promise<void>,
): Promise<boolean> {
  const snapshot = await latestSnapshot();
  if (!snapshot) return false;
  await restore(snapshot.payload);
  return true;
}

export function attachSnapshotFlushListeners(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const flush = () => {
    void flushSnapshot();
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  return () => {
    window.removeEventListener("pagehide", flush);
  };
}

export async function resetSnapshotsForTests(): Promise<void> {
  if (snapshotsDb) {
    snapshotsDb.close();
    snapshotsDb = undefined;
  }
  await Dexie.delete("hardwarepro-snapshots");
}
