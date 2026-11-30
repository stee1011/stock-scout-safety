import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  authenticateLocalUser,
  findLocalUser,
  initializeLocalStore,
  loadLocalStore,
  replaceLocalStore,
  updateLocalPassword,
} from "@/db/hardwarepro";
import { attachSnapshotFlushListeners, latestSnapshot, restoreLatestSnapshot } from "@/db/snapshots";
import { flushSqliteBackup, initializeSqliteBackup } from "@/db/sqlite-backup";
import type { LocalStoreData, LocalUser } from "@/db/types";
import { newSessionToken } from "@/lib/local-auth";

const SESSION_KEY = "hardwarepro.session";
const SESSION_TIMEOUT = 30 * 60 * 1000;

interface SessionRecord {
  userId: string;
  token: string;
  lastActivity: number;
}

interface HardwareProContextValue {
  data: LocalStoreData;
  user: LocalUser | null;
  ready: boolean;
  error: string | null;
  storagePersisted: boolean | null;
  refresh: () => Promise<void>;
  signIn: (username: string, password: string) => Promise<boolean>;
  signOut: () => void;
  changePassword: (password: string) => Promise<void>;
  restoreSessionUser: (userId: string) => Promise<void>;
  setLocalError: (message: string | null) => void;
  hasSnapshot: boolean;
  restoreFromSnapshot: () => Promise<boolean>;
}

const emptyData: LocalStoreData = {
  items: [],
  users: [],
  movements: [],
  audit: [],
    messages: [],
    importedDocuments: [],
    settings: {
      id: "main",
      companyName: "HardwarePro",
      ownerPhone: "",
      currency: "KES",
      categories: [],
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
  };

const HardwareProContext = createContext<HardwareProContextValue | null>(null);

function parseSession(): SessionRecord | null {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === "object" &&
      "userId" in value &&
      typeof value.userId === "string" &&
      "token" in value &&
      typeof value.token === "string" &&
      "lastActivity" in value &&
      typeof value.lastActivity === "number"
    ) {
      return value as SessionRecord;
    }
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
  }
  return null;
}

export function HardwareProProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(emptyData);
  const [user, setUser] = useState<LocalUser | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [hasSnapshot, setHasSnapshot] = useState(false);

  const refresh = useCallback(async () => {
    const currentData = await loadLocalStore();
    setData(currentData);
    if (user) {
      const currentUser = currentData.users.find((candidate) => candidate.id === user.id);
      if (!currentUser || !currentUser.active) {
        sessionStorage.removeItem(SESSION_KEY);
        setUser(null);
      } else {
        setUser(currentUser);
      }
    }
  }, [user]);

  const signOut = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
  }, []);

  const restoreSessionUser = useCallback(async (userId: string) => {
    const existing = await findLocalUser(userId);
    if (existing?.active) setUser(existing);
    else signOut();
  }, [signOut]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await initializeLocalStore();
        const currentData = await loadLocalStore();
        await initializeSqliteBackup(loadLocalStore);
        if (!active) return;
        setData(currentData);
        setHasSnapshot(Boolean(await latestSnapshot()));
        const session = parseSession();
        if (session && Date.now() - session.lastActivity < SESSION_TIMEOUT) {
          const currentUser = currentData.users.find((candidate) => candidate.id === session.userId);
          if (currentUser?.active) setUser(currentUser);
          else sessionStorage.removeItem(SESSION_KEY);
        } else if (session) {
          sessionStorage.removeItem(SESSION_KEY);
        }
        const storage = navigator.storage;
        if (storage) {
          const alreadyPersisted = await storage.persisted();
          const persisted = alreadyPersisted || (await storage.persist());
          if (active) setStoragePersisted(persisted);
        } else if (active) {
          setStoragePersisted(false);
        }
      } catch {
        if (active) {
          setHasSnapshot(Boolean(await latestSnapshot()));
          setError("The local inventory could not be opened. Restore the latest snapshot or a backup file to continue.");
        }
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", data.settings.darkMode);
  }, [data.settings.darkMode]);

  useEffect(() => attachSnapshotFlushListeners(), []);

  useEffect(() => {
    const flush = () => {
      void flushSqliteBackup();
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  useEffect(() => {
    if (!user) return;
    const updateActivity = () => {
      const session = parseSession();
      if (!session) return;
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, lastActivity: Date.now() }));
    };
    const checkTimeout = () => {
      const session = parseSession();
      if (!session || Date.now() - session.lastActivity >= SESSION_TIMEOUT) signOut();
    };
    document.addEventListener("pointerdown", updateActivity);
    document.addEventListener("keydown", updateActivity);
    const timer = window.setInterval(checkTimeout, 30_000);
    return () => {
      document.removeEventListener("pointerdown", updateActivity);
      document.removeEventListener("keydown", updateActivity);
      window.clearInterval(timer);
    };
  }, [user, signOut]);

  const signIn = useCallback(async (username: string, password: string) => {
    const matched = await authenticateLocalUser(username, password);
    if (!matched) return false;
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ userId: matched.id, token: newSessionToken(), lastActivity: Date.now() } satisfies SessionRecord),
    );
    setUser(matched);
    return true;
  }, []);

  const restoreFromSnapshot = useCallback(async () => {
    const restored = await restoreLatestSnapshot(replaceLocalStore);
    if (!restored) return false;
    await refresh();
    setError(null);
    return true;
  }, [refresh]);

  const changePassword = useCallback(async (password: string) => {
    if (!user) throw new Error("Sign in again before changing your password.");
    const updatedUser = await updateLocalPassword(user.id, password);
    setUser(updatedUser);
    await refresh();
  }, [refresh, user]);

  const value = useMemo<HardwareProContextValue>(
    () => ({
      data,
      user,
      ready,
      error,
      storagePersisted,
      refresh,
      signIn,
      signOut,
      changePassword,
      restoreSessionUser,
      setLocalError: setError,
      hasSnapshot,
      restoreFromSnapshot,
    }),
    [data, user, ready, error, storagePersisted, refresh, signIn, signOut, changePassword, restoreSessionUser, hasSnapshot, restoreFromSnapshot],
  );

  return <HardwareProContext.Provider value={value}>{children}</HardwareProContext.Provider>;
}

export function useHardwarePro(): HardwareProContextValue {
  const context = useContext(HardwareProContext);
  if (!context) throw new Error("HardwareProProvider is missing.");
  return context;
}