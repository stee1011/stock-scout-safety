import {
  Bell,
  Boxes,
  ClipboardList,
  FileBarChart,
  Home,
  Menu,
  ScanLine,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  Wifi,
  WifiOff,
  ArrowDownToLine,
  ArrowUpFromLine,
  Tag,
  History,
  FolderSync,
  MessageSquare,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { AccessDenied } from "@/components/hardwarepro/login-screen";
import { DashboardScreen } from "@/components/hardwarepro/dashboard-screen";
import { InventoryScreen, ItemDetailScreen } from "@/components/hardwarepro/inventory-screen";
import {
  AuditScreen,
  ExchangeScreen,
  LabelsScreen,
  MessagesScreen,
  NotificationsScreen,
  PendingOutboxBanner,
  ReportsScreen,
  ScanScreen,
  SettingsScreen,
  TransactionsScreen,
  UsersScreen,
} from "@/components/hardwarepro/reports-and-ops";
import { StockScreen } from "@/components/hardwarepro/stock-screen";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  getSqliteBackupStatus,
  subscribeSqliteBackupStatus,
  type SqliteBackupStatus,
} from "@/db/sqlite-backup";
import type { AppSection } from "@/db/types";
import { canAccessSection } from "@/lib/local-auth";
import { stockStatus } from "@/lib/reports";
import { cn } from "@/lib/utils";

const ADMIN_NAV: Array<{ id: AppSection; label: string; icon: typeof Home }> = [
  { id: "dashboard", label: "Dashboard", icon: Home },
  { id: "inventory", label: "Inventory", icon: Boxes },
  { id: "stock-in", label: "Stock In", icon: ArrowDownToLine },
  { id: "stock-out", label: "Stock Out", icon: ArrowUpFromLine },
  { id: "adjustments", label: "Adjustments", icon: SlidersHorizontal },
  { id: "transactions", label: "Transactions", icon: ClipboardList },
  { id: "reports", label: "Reports", icon: FileBarChart },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "labels", label: "Barcode Labels", icon: Tag },
  { id: "users", label: "Users", icon: Users },
  { id: "audit", label: "Audit Log", icon: History },
  { id: "exchange", label: "Data Exchange", icon: FolderSync },
  { id: "settings", label: "Settings", icon: Settings },
];

const WORKER_NAV: Array<{ id: AppSection; label: string; icon: typeof Home }> = [
  { id: "dashboard", label: "Home", icon: Home },
  { id: "stock-in", label: "Stock In", icon: ArrowDownToLine },
  { id: "stock-out", label: "Stock Out", icon: ArrowUpFromLine },
  { id: "scan", label: "Scan", icon: ScanLine },
  { id: "inventory", label: "Items", icon: Boxes },
  { id: "messages", label: "Send", icon: MessageSquare },
];

export function AppWorkspace() {
  const { data, user, signOut, storagePersisted } = useHardwarePro();
  const [section, setSection] = useState<AppSection>("dashboard");
  const [itemId, setItemId] = useState<string | null>(null);
  const [messageDraft, setMessageDraft] = useState<{ title: string; message: string } | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [unknownBarcode, setUnknownBarcode] = useState<string | undefined>(undefined);
  const [backupStatus, setBackupStatus] = useState<SqliteBackupStatus>(getSqliteBackupStatus());
  const clearMessageDraft = useCallback(() => setMessageDraft(null), []);

  useEffect(() => subscribeSqliteBackupStatus(setBackupStatus), []);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!user) return null;
  const nav = user.role === "admin" ? ADMIN_NAV : WORKER_NAV;
  const lowCount = data.items.filter((item) => !item.archived && stockStatus(item) !== "in").length;
  const pending = data.messages.filter((message) => message.status === "pending").length;
  const allowed = canAccessSection(user.role, section);

  function go(next: AppSection) {
    setSection(next);
    setItemId(null);
  }

  function openItem(id: string) {
    setItemId(id);
    setSection("item");
  }

  let body: ReactNode;
  if (!allowed) body = <AccessDenied onBack={() => go("dashboard")} />;
  else if (section === "item" && itemId) {
    body = (
      <ItemDetailScreen
        itemId={itemId}
        onBack={() => go("inventory")}
        onSection={(next) => go(next)}
      />
    );
  } else if (section === "dashboard") {
    body = (
      <DashboardScreen
        onSection={go}
        onOpenItem={openItem}
        onDraftMessage={(title, message) => {
          setMessageDraft({ title, message });
          go("messages");
        }}
      />
    );
  } else if (section === "inventory") {
    body = (
      <InventoryScreen
        {...(unknownBarcode ? { prefillBarcode: unknownBarcode } : {})}
        onOpenItem={(id) => {
          setItemId(id);
          setSection("item");
        }}
      />
    );
  } else if (section === "stock-in") {
    body = (
      <StockScreen
        type="in"
        onUnknownBarcode={(code) => {
          setUnknownBarcode(code);
          go("inventory");
        }}
      />
    );
  } else if (section === "stock-out")
    body = <StockScreen type="out" onUnknownBarcode={() => undefined} />;
  else if (section === "adjustments")
    body = <StockScreen type="adjust" onUnknownBarcode={() => undefined} />;
  else if (section === "transactions") body = <TransactionsScreen />;
  else if (section === "reports") body = <ReportsScreen />;
  else if (section === "messages") {
    body = <MessagesScreen initialDraft={messageDraft} onDraftConsumed={clearMessageDraft} />;
  } else if (section === "notifications") body = <NotificationsScreen />;
  else if (section === "labels") body = <LabelsScreen />;
  else if (section === "users") body = <UsersScreen />;
  else if (section === "audit") body = <AuditScreen />;
  else if (section === "exchange") body = <ExchangeScreen />;
  else if (section === "settings") body = <SettingsScreen storagePersisted={storagePersisted} />;
  else if (section === "scan") {
    body = (
      <ScanScreen
        onFound={(item) => {
          openItem(item.id);
        }}
        onUnknown={(code) => {
          setUnknownBarcode(code);
          go("inventory");
        }}
      />
    );
  } else body = <DashboardScreen />;

  return (
    <div className="min-h-screen bg-background">
      {!online ? (
        <div className="bg-slate-900 px-4 py-2 text-center text-sm text-white">
          You are offline. All features remain available and your data is saved on this device.
        </div>
      ) : null}
      {user.role === "admin" && (!backupStatus.enabled || backupStatus.state === "error") ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-center gap-2 bg-warning-muted px-4 py-2 text-sm"
        >
          <span>
            {backupStatus.state === "error"
              ? `Automatic SQLite backup problem: ${backupStatus.error}`
              : "Automatic SQLite backup is not configured."}
          </span>
          <Button size="sm" variant="outline" onClick={() => go("settings")}>
            Open Settings
          </Button>
        </div>
      ) : null}
      <div className={cn("flex", user.role === "admin" ? "min-h-screen" : "min-h-screen flex-col")}>
        {user.role === "admin" ? (
          <aside
            className={cn(
              "no-print hidden shrink-0 bg-sidebar text-sidebar-foreground md:flex md:flex-col",
              collapsed ? "w-16" : "w-60",
            )}
          >
            <div className="flex items-center justify-between px-3 py-4">
              {!collapsed ? (
                <span className="font-semibold">HardwarePro</span>
              ) : (
                <span className="text-xs">HP</span>
              )}
              <Button
                size="icon"
                variant="ghost"
                className="text-sidebar-foreground"
                onClick={() => setCollapsed((value) => !value)}
              >
                <Menu className="h-4 w-4" />
              </Button>
            </div>
            <nav className="flex-1 space-y-1 px-2">
              {nav.map((item) => (
                <button
                  key={item.id}
                  onClick={() => go(item.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-sidebar-accent",
                    section === item.id && "bg-sidebar-accent",
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {!collapsed ? item.label : null}
                </button>
              ))}
            </nav>
          </aside>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print flex items-center justify-between gap-3 border-b bg-card px-4 py-3">
            <div>
              <p className="font-semibold">{data.settings.companyName}</p>
              <p className="text-xs text-muted-foreground">{user.displayName}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">
                {user.role === "admin" ? "Administrator" : "Worker"}
              </Badge>
              {online ? (
                <Wifi className="h-4 w-4 text-success" aria-label="Online" />
              ) : (
                <WifiOff className="h-4 w-4 text-danger" aria-label="Offline" />
              )}
              <Button
                size="icon"
                variant="outline"
                onClick={() => go(user.role === "admin" ? "notifications" : "messages")}
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
              </Button>
              {lowCount > 0 ? <Badge variant="destructive">{lowCount} low stock</Badge> : null}
              {pending > 0 ? <Badge>{pending} pending</Badge> : null}
              <Button variant="outline" size="sm" onClick={signOut}>
                Sign out
              </Button>
            </div>
          </header>
          <main className="flex-1 px-4 py-5 pb-24 md:pb-6">
            <PendingOutboxBanner />
            <div className="mx-auto max-w-6xl">{body}</div>
          </main>
          {user.role === "worker" ? (
            <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t bg-card md:static md:flex md:justify-center">
              {WORKER_NAV.map((item) => (
                <button
                  key={item.id}
                  onClick={() => go(item.id)}
                  className={cn(
                    "flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px]",
                    section === item.id && "text-primary",
                  )}
                >
                  <item.icon className="h-5 w-5" />
                  {item.label}
                </button>
              ))}
            </nav>
          ) : (
            <nav className="no-print flex gap-2 overflow-x-auto border-t bg-card px-2 py-2 md:hidden">
              {ADMIN_NAV.map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant={section === item.id ? "default" : "outline"}
                  onClick={() => go(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </nav>
          )}
        </div>
      </div>
      <div className="hidden print-only p-6">
        <h1>{data.settings.companyName}</h1>
        <p>Printed from HardwarePro</p>
      </div>
    </div>
  );
}

export function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="w-full max-w-md space-y-3 px-6">
        <div className="h-8 w-40 animate-pulse rounded bg-muted" />
        <div className="h-24 animate-pulse rounded-xl bg-muted" />
        <div className="h-24 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}

export { ShieldAlert };
