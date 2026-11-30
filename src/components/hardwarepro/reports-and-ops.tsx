import { format } from "date-fns";
import { Bell, FileDown, Printer, Shield, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/hardwarepro/empty-state";
import { CameraScanner, KeyboardScanField } from "@/components/hardwarepro/scan-tools";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  clearDemoMovements,
  createLocalWorker,
  createOwnerMessage,
  exportLocalBackup,
  exportWorkerEntries,
  importLocalBackup,
  importWorkerEntries,
  loadLocalStore,
  markEntriesExported,
  recalculateStockFromLedger,
  saveAppSettings,
  setLocalUserActive,
  setOwnerMessageStatus,
  voidStockMovement,
} from "@/db/hardwarepro";
import {
  disableSqliteBackup,
  enableSqliteBackup,
  flushSqliteBackup,
  getSqliteBackupStatus,
  readSqliteBackup,
  subscribeSqliteBackupStatus,
  supportsSqliteFileBackup,
  type SqliteBackupStatus,
} from "@/db/sqlite-backup";
import type { InventoryItem, OwnerMessage, StockMovement } from "@/db/types";
import { generateCode128Value, renderBarcodeSvg } from "@/lib/barcode";
import { exportCsv, exportExcel, exportPdf, shareOrDownloadPdf } from "@/lib/export-files";
import { canViewCosts } from "@/lib/local-auth";
import { formatMoney, fromMinorUnits, roundQuantity, toMinorUnits } from "@/lib/money";
import {
  buildGoodsReport,
  inventoryValueMinor,
  rangeFromKey,
  stockStatus,
  visibleMovements,
  type ReportRangeKey,
} from "@/lib/reports";
import { settingsSchema, workerSchema } from "@/lib/schemas";
import { userFacingError } from "@/lib/user-message";
import {
  formatDailySummary,
  formatLowStockAlert,
  formatRestockRequest,
  openWhatsApp,
} from "@/services/whatsappService";

export function TransactionsScreen() {
  const { data, user, refresh } = useHardwarePro();
  if (!user) return null;
  const actor = user;
  const rows = visibleMovements(data.movements, user.role, user.id);
  async function onVoid(id: string) {
    if (!window.confirm("Void this posted document and post a reversal?")) return;
    try {
      await voidStockMovement(id, actor);
      await refresh();
      toast.success("The document was voided and stock was restored.");
    } catch (caught) {
      toast.error(userFacingError(caught, "The document could not be voided."));
    }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Transactions</h1>
      {rows.length === 0 ? (
        <EmptyState
          icon={FileDown}
          title="No transactions"
          message="Stock receipts and sales will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[800px] text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Qty</th>
                <th className="px-3 py-2">Total</th>
                <th className="px-3 py-2">By</th>
                {user.role === "admin" ? <th className="px-3 py-2">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((movement) => (
                <tr key={movement.id} className="border-t">
                  <td className="px-3 py-2">
                    {format(new Date(movement.date), "d MMM yyyy HH:mm")}
                  </td>
                  <td className="px-3 py-2 uppercase">{movement.type}</td>
                  <td className="px-3 py-2">{movement.itemName}</td>
                  <td className="px-3 py-2">{roundQuantity(movement.quantity)}</td>
                  <td className="px-3 py-2">
                    {formatMoney(movement.total, data.settings.currency)}
                  </td>
                  <td className="px-3 py-2">{movement.userName}</td>
                  {user.role === "admin" ? (
                    <td className="px-3 py-2">
                      <Button size="sm" variant="outline" onClick={() => void onVoid(movement.id)}>
                        Void
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ReportsScreen() {
  const { data, user } = useHardwarePro();
  const [key, setKey] = useState<ReportRangeKey>("today");
  const [from, setFrom] = useState(format(new Date(), "yyyy-MM-dd"));
  const [to, setTo] = useState(format(new Date(), "yyyy-MM-dd"));
  if (!user) return null;
  const range = rangeFromKey(key, {
    start: new Date(`${from}T00:00:00`),
    end: new Date(`${to}T23:59:59`),
  });
  const movements = visibleMovements(data.movements, user.role, user.id).filter((movement) => {
    const time = new Date(movement.date).getTime();
    return time >= range.start.getTime() && time <= range.end.getTime();
  });
  const report = buildGoodsReport(movements);
  const showCosts = canViewCosts(user.role);
  const rangeLabel = `${format(range.start, "d MMM yyyy")} - ${format(range.end, "d MMM yyyy")}`;
  const receivedRows = report.received.map((movement) =>
    row(movement, data.settings.currency, showCosts, true),
  );
  const soldRows = report.sold.map((movement) =>
    row(movement, data.settings.currency, showCosts, false),
  );

  function tables() {
    return [
      {
        title: "Goods Received",
        columns: [
          "Item",
          "SKU",
          "Qty",
          showCosts ? "Unit cost" : "Unit",
          "Line total",
          "Supplier",
          "Date",
          "By",
        ],
        rows: receivedRows,
        totals: [
          "TOTAL",
          "",
          String(roundQuantity(report.receivedQty)),
          "",
          formatMoney(report.receivedCost, data.settings.currency),
          "",
          "",
          "",
        ],
      },
      {
        title: "Goods Sold",
        columns: ["Item", "SKU", "Qty", "Unit price", "Line total", "Customer", "Date", "By"],
        rows: soldRows,
        totals: [
          "TOTAL",
          "",
          String(roundQuantity(report.soldQty)),
          "",
          formatMoney(report.soldValue, data.settings.currency),
          "",
          "",
          "",
        ],
      },
    ];
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Reports</h1>
      <div className="flex flex-wrap gap-2">
        {(["today", "week", "month", "custom"] as const).map((option) => (
          <Button
            key={option}
            variant={key === option ? "default" : "outline"}
            onClick={() => setKey(option)}
          >
            {option === "today"
              ? "Today"
              : option === "week"
                ? "This week"
                : option === "month"
                  ? "This month"
                  : "Custom"}
          </Button>
        ))}
        {key === "custom" ? (
          <>
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Summary
          label="Received cost"
          value={
            showCosts ? formatMoney(report.receivedCost, data.settings.currency) : "Restricted"
          }
        />
        <Summary
          label="Sales value"
          value={formatMoney(report.soldValue, data.settings.currency)}
        />
        <Summary
          label="Net difference"
          value={
            showCosts ? formatMoney(report.netDifference, data.settings.currency) : "Restricted"
          }
        />
        <Summary
          label="Estimated profit"
          value={
            showCosts ? formatMoney(report.estimatedProfit, data.settings.currency) : "Restricted"
          }
        />
      </div>
      <ReportTable
        title="Goods received"
        rows={report.received}
        currency={data.settings.currency}
        showCost={showCosts}
      />
      <ReportTable
        title="Goods sold"
        rows={report.sold}
        currency={data.settings.currency}
        showCost={false}
        selling
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => exportCsv("goods-received-sold.csv", tables())}>
          Export CSV
        </Button>
        <Button variant="outline" onClick={() => exportExcel("goods-received-sold.xlsx", tables())}>
          Export Excel
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const blob = exportPdf(
              "goods-received-sold.pdf",
              data.settings,
              "Goods Received vs Goods Sold",
              user.displayName,
              rangeLabel,
              tables(),
            );
            void shareOrDownloadPdf(
              blob,
              "goods-received-sold.pdf",
              "Goods Received vs Goods Sold",
            );
          }}
        >
          Export PDF
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          Print
        </Button>
      </div>
      {user.role === "admin" ? <AdminExtraReports /> : null}
    </div>
  );
}

function row(
  movement: StockMovement,
  currency: string,
  showCost: boolean,
  received: boolean,
): string[] {
  return [
    movement.itemName,
    movement.sku,
    String(roundQuantity(movement.quantity)),
    received && !showCost
      ? "-"
      : formatMoney(received ? movement.unitCost : movement.unitPrice, currency),
    formatMoney(movement.total, currency),
    movement.counterparty,
    format(new Date(movement.date), "d MMM yyyy"),
    movement.userName,
  ];
}

function ReportTable({
  title,
  rows,
  currency,
  showCost,
  selling,
}: {
  title: string;
  rows: StockMovement[];
  currency: string;
  showCost: boolean;
  selling?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <h2 className="border-b px-3 py-2 font-semibold">{title}</h2>
      <table className="w-full min-w-[800px] text-sm">
        <thead className="bg-muted/60 text-left">
          <tr>
            <th className="px-3 py-2">Item</th>
            <th className="px-3 py-2">SKU</th>
            <th className="px-3 py-2">Qty</th>
            <th className="px-3 py-2">{selling ? "Price" : "Cost"}</th>
            <th className="px-3 py-2">Total</th>
            <th className="px-3 py-2">Party</th>
            <th className="px-3 py-2">By</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((movement) => (
            <tr key={movement.id} className="border-t">
              <td className="px-3 py-2">{movement.itemName}</td>
              <td className="px-3 py-2">{movement.sku}</td>
              <td className="px-3 py-2">{roundQuantity(movement.quantity)}</td>
              <td className="px-3 py-2">
                {formatMoney(
                  selling ? movement.unitPrice : showCost ? movement.unitCost : 0,
                  currency,
                )}
              </td>
              <td className="px-3 py-2">{formatMoney(movement.total, currency)}</td>
              <td className="px-3 py-2">{movement.counterparty}</td>
              <td className="px-3 py-2">{movement.userName}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}

function AdminExtraReports() {
  const { data } = useHardwarePro();
  const low = data.items.filter((item) => !item.archived && stockStatus(item) !== "in");
  const value = inventoryValueMinor(data.items.filter((item) => !item.archived));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Additional admin reports</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>Inventory valuation: {formatMoney(value, data.settings.currency)}</p>
        <p>Low or out of stock items: {low.length}</p>
        <p>
          Worker activity entries:{" "}
          {data.movements.filter((movement) => movement.userId !== "user-admin").length}
        </p>
      </CardContent>
    </Card>
  );
}

export function MessagesScreen({
  initialDraft,
  onDraftConsumed,
}: {
  initialDraft?: { title: string; message: string } | null;
  onDraftConsumed?: () => void;
} = {}) {
  const { data, user, refresh } = useHardwarePro();
  const [preview, setPreview] = useState(initialDraft?.message ?? "");
  const [messageTitle, setMessageTitle] = useState(initialDraft?.title ?? "Owner update");
  const [selected, setSelected] = useState<string[]>([]);
  const [sendingMessageId, setSendingMessageId] = useState<string | null>(null);
  useEffect(() => {
    if (!initialDraft) return;
    setPreview(initialDraft.message);
    setMessageTitle(initialDraft.title);
    onDraftConsumed?.();
  }, [initialDraft, onDraftConsumed]);
  if (!user) return null;
  const actor = user;
  const pending = data.messages.filter((message) => message.status === "pending");

  async function sendPendingMessage(message: OwnerMessage) {
    if (!navigator.onLine || !data.settings.ownerPhone) {
      toast.error(
        "Connect to the internet and configure the owner's WhatsApp number to send this message.",
      );
      return;
    }
    setSendingMessageId(message.id);
    try {
      if (!openWhatsApp(data.settings.ownerPhone, message.message)) {
        toast.error("WhatsApp could not be opened. The message is still pending.");
        return;
      }
      await setOwnerMessageStatus(message.id, "sent", actor);
      await refresh();
      toast.success("WhatsApp opened with the pending message.");
    } catch (caught) {
      toast.error(userFacingError(caught, "The pending message could not be sent."));
    } finally {
      setSendingMessageId(null);
    }
  }

  async function queueAndMaybeSend(title: string, body: string) {
    const record = await createOwnerMessage(title, body, actor);
    if (
      navigator.onLine &&
      data.settings.ownerPhone &&
      openWhatsApp(data.settings.ownerPhone, body)
    ) {
      await setOwnerMessageStatus(record.id, "sent", actor);
      toast.success("WhatsApp opened with the message.");
    } else {
      toast.success("Message queued as pending.");
    }
    await refresh();
  }

  const todayMoves = visibleMovements(data.movements, user.role, user.id).filter(
    (movement) =>
      format(new Date(movement.date), "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd"),
  );
  const todaySales = todayMoves
    .filter((movement) => movement.type === "out")
    .reduce((sum, movement) => sum + movement.total, 0);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Send to Owner</h1>
      {!navigator.onLine && pending.length > 0 ? (
        <div className="rounded-md border bg-warning-muted px-3 py-2 text-sm">
          Messages are stored as pending while this device is offline.
        </div>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>End-of-day summary</CardTitle>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => {
                const body = formatDailySummary({
                  receivedQty: todayMoves
                    .filter((m) => m.type === "in")
                    .reduce((s, m) => s + m.quantity, 0),
                  soldQty: todayMoves
                    .filter((m) => m.type === "out")
                    .reduce((s, m) => s + m.quantity, 0),
                  salesValueLabel: formatMoney(todaySales, data.settings.currency),
                  entries: todayMoves.length,
                  workerName: user.displayName,
                  dateLabel: format(new Date(), "d MMMM yyyy"),
                });
                setPreview(body);
              }}
            >
              Preview summary
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Restock request</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.items
              .filter((item) => !item.archived && stockStatus(item) !== "in")
              .map((item) => (
                <label key={item.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selected.includes(item.id)}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, item.id]
                          : current.filter((id) => id !== item.id),
                      )
                    }
                  />
                  {item.name}
                </label>
              ))}
            <Button
              variant="outline"
              onClick={() => {
                const items = data.items.filter((item) => selected.includes(item.id));
                setPreview(formatRestockRequest(items, user.displayName));
              }}
            >
              Preview restock request
            </Button>
          </CardContent>
        </Card>
      </div>
      <div>
        <Label>Message title</Label>
        <Input
          className="mt-1"
          value={messageTitle}
          onChange={(event) => setMessageTitle(event.target.value)}
        />
        <Label>Preview</Label>
        <Textarea
          className="mt-1 min-h-40"
          value={preview}
          onChange={(event) => setPreview(event.target.value)}
        />
        <Button
          className="mt-2"
          disabled={!preview.trim() || !messageTitle.trim()}
          onClick={() => void queueAndMaybeSend(messageTitle, preview)}
        >
          Send
        </Button>
      </div>
      <h2 className="font-semibold">History</h2>
      {data.messages.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No messages yet"
          message="Updates sent to the owner will be listed here."
        />
      ) : (
        <ul className="space-y-2">
          {data.messages.map((message) => (
            <li key={message.id} className="rounded-lg border bg-card p-3 text-sm">
              <div className="flex justify-between gap-2">
                <strong>{message.title}</strong>
                <span className="uppercase text-muted-foreground">{message.status}</span>
              </div>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-muted-foreground">
                {message.message}
              </pre>
              {message.status === "pending" ? (
                <Button
                  size="sm"
                  className="mt-2"
                  onClick={() => void sendPendingMessage(message)}
                  disabled={sendingMessageId !== null}
                >
                  Send now
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NotificationsScreen() {
  const { data, user } = useHardwarePro();
  if (!user) return null;
  const low = data.items.filter((item) => !item.archived && stockStatus(item) === "low");
  const out = data.items.filter((item) => !item.archived && stockStatus(item) === "out");
  const large = data.movements.filter(
    (movement) => movement.type === "out" && movement.total >= data.settings.largeSaleThreshold,
  );
  function send(item: InventoryItem) {
    const body = formatLowStockAlert(item, data.settings.currency);
    if (data.settings.ownerPhone) openWhatsApp(data.settings.ownerPhone, body);
    else toast.error("Set the owner number in Settings first.");
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Notifications</h1>
      <section>
        <h2 className="mb-2 font-medium">Low stock</h2>
        {low.map((item) => (
          <div
            key={item.id}
            className="mb-2 flex items-center justify-between rounded-md border bg-card px-3 py-2 text-sm"
          >
            <span>{item.name}</span>
            <Button size="sm" variant="outline" onClick={() => send(item)}>
              Send via WhatsApp
            </Button>
          </div>
        ))}
      </section>
      <section>
        <h2 className="mb-2 font-medium">Out of stock</h2>
        {out.map((item) => (
          <div
            key={item.id}
            className="mb-2 flex items-center justify-between rounded-md border bg-card px-3 py-2 text-sm"
          >
            <span>{item.name}</span>
            <Button size="sm" variant="outline" onClick={() => send(item)}>
              Send via WhatsApp
            </Button>
          </div>
        ))}
      </section>
      <section>
        <h2 className="mb-2 font-medium">Large sales</h2>
        {large.map((movement) => (
          <div key={movement.id} className="mb-2 rounded-md border bg-card px-3 py-2 text-sm">
            {movement.itemName} - {formatMoney(movement.total, data.settings.currency)}
          </div>
        ))}
      </section>
    </div>
  );
}

export function LabelsScreen() {
  const { data } = useHardwarePro();
  const [selected, setSelected] = useState<string[]>([]);
  const items = data.items.filter((item) => !item.archived);
  const chosen = items.filter((item) => selected.includes(item.id));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Barcode Labels</h1>
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <label
            key={item.id}
            className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm"
          >
            <input
              type="checkbox"
              checked={selected.includes(item.id)}
              onChange={(event) =>
                setSelected((current) =>
                  event.target.checked
                    ? [...current, item.id]
                    : current.filter((id) => id !== item.id),
                )
              }
            />
            {item.name}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={() => window.print()}>Print labels</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-3">
        {chosen.map((item) => {
          const code = item.barcode || generateCode128Value(item.sku);
          return (
            <div
              key={item.id}
              className="rounded-md border bg-white p-3 text-center text-slate-900"
            >
              <p className="text-sm font-semibold">{item.name}</p>
              <p className="text-xs">{formatMoney(item.sellingPrice, data.settings.currency)}</p>
              <div className="mt-2" dangerouslySetInnerHTML={{ __html: renderBarcodeSvg(code) }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function UsersScreen() {
  const { data, user, refresh } = useHardwarePro();
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (!user) return null;
  const actor = user;
  async function addWorker(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = workerSchema.safeParse({
      displayName: form.get("displayName"),
      username: form.get("username"),
      password: form.get("password"),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues)
        next[String(issue.path[0] ?? "form")] = issue.message;
      setErrors(next);
      return;
    }
    try {
      await createLocalWorker(
        parsed.data["displayName"],
        parsed.data["username"],
        parsed.data["password"],
        actor,
      );
      await refresh();
      toast.success("Worker account created.");
      event.currentTarget.reset();
    } catch (caught) {
      toast.error(userFacingError(caught, "The worker could not be added."));
    }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Users</h1>
      <form
        onSubmit={(event) => void addWorker(event)}
        className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-4"
      >
        <div>
          <Label>Name</Label>
          <Input name="displayName" className="mt-1" />
          {errors["displayName"] ? (
            <p className="text-sm text-danger">{errors["displayName"]}</p>
          ) : null}
        </div>
        <div>
          <Label>Username</Label>
          <Input name="username" className="mt-1" />
          {errors["username"] ? <p className="text-sm text-danger">{errors["username"]}</p> : null}
        </div>
        <div>
          <Label>Temporary password</Label>
          <Input name="password" type="password" className="mt-1" />
          {errors["password"] ? <p className="text-sm text-danger">{errors["password"]}</p> : null}
        </div>
        <div className="flex items-end">
          <Button type="submit">
            <Users className="h-4 w-4" />
            Add worker
          </Button>
        </div>
      </form>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Username</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.users.map((account) => (
              <tr key={account.id} className="border-t">
                <td className="px-3 py-2">{account.displayName}</td>
                <td className="px-3 py-2">{account.username}</td>
                <td className="px-3 py-2 uppercase">{account.role}</td>
                <td className="px-3 py-2">{account.active ? "Active" : "Disabled"}</td>
                <td className="px-3 py-2">
                  {account.role === "worker" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void setLocalUserActive(account.id, !account.active, actor).then(refresh)
                      }
                    >
                      {account.active ? "Disable" : "Enable"}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AuditScreen() {
  const { data } = useHardwarePro();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Audit Log</h1>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted/60 text-left">
            <tr>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Actor</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Details</th>
            </tr>
          </thead>
          <tbody>
            {data.audit.map((entry) => (
              <tr key={entry.id} className="border-t">
                <td className="px-3 py-2">
                  {format(new Date(entry.createdAt), "d MMM yyyy HH:mm")}
                </td>
                <td className="px-3 py-2">{entry.actorName}</td>
                <td className="px-3 py-2">{entry.action}</td>
                <td className="px-3 py-2">{entry.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ExchangeScreen() {
  const { user, refresh } = useHardwarePro();
  if (!user) return null;
  const actor = user;
  async function onExport() {
    const file = await exportWorkerEntries(actor.id);
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const nativeFile = new File(
      [blob],
      `hardwarepro-entries-${format(new Date(), "yyyyMMdd")}.hwp`,
      { type: "application/json" },
    );
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    if (typeof navigator.share === "function" && nav.canShare?.({ files: [nativeFile] })) {
      await navigator.share({ files: [nativeFile], title: "HardwarePro entries" });
    } else {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = nativeFile.name;
      link.click();
      URL.revokeObjectURL(url);
    }
    await markEntriesExported(actor);
    await refresh();
    toast.success("Entries exported successfully.");
  }
  async function onImport(file: File | undefined) {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const result = await importWorkerEntries(parsed, actor);
      await refresh();
      toast.success(`Import complete. ${result.imported} added, ${result.skipped} skipped.`);
    } catch (caught) {
      toast.error(userFacingError(caught, "The entries file could not be imported."));
    }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Data Exchange</h1>
      {user.role === "worker" ? (
        <Button onClick={() => void onExport()}>Export my entries</Button>
      ) : (
        <div className="space-y-3">
          <Label>Import entries (.hwp)</Label>
          <Input
            type="file"
            accept=".hwp,.json"
            onChange={(event) => void onImport(event.target.files?.[0])}
          />
        </div>
      )}
    </div>
  );
}

export function SettingsScreen({ storagePersisted }: { storagePersisted: boolean | null }) {
  const { data, user, refresh } = useHardwarePro();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [darkMode, setDarkMode] = useState(data.settings.darkMode);
  const [alertLowStock, setAlertLowStock] = useState(data.settings.alertLowStock);
  const [alertOutOfStock, setAlertOutOfStock] = useState(data.settings.alertOutOfStock);
  const [alertLargeSale, setAlertLargeSale] = useState(data.settings.alertLargeSale);
  const [sqliteStatus, setSqliteStatus] = useState<SqliteBackupStatus>(getSqliteBackupStatus());
  useEffect(() => subscribeSqliteBackupStatus(setSqliteStatus), []);
  if (!user) return null;
  const actor = user;
  const backupDue =
    !data.settings.lastBackupAt ||
    Date.now() - new Date(data.settings.lastBackupAt).getTime() > 7 * 24 * 60 * 60 * 1000;
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = settingsSchema.safeParse({
      companyName: form.get("companyName"),
      ownerPhone: form.get("ownerPhone"),
      currency: form.get("currency"),
      largeSaleThreshold: form.get("largeSaleThreshold"),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues)
        next[String(issue.path[0] ?? "form")] = issue.message;
      setErrors(next);
      return;
    }
    try {
      await saveAppSettings(
        {
          ...data.settings,
          ...parsed.data,
          ownerPhone: parsed.data.ownerPhone || "254",
          largeSaleThreshold: toMinorUnits(parsed.data.largeSaleThreshold),
          darkMode,
          alertLowStock,
          alertOutOfStock,
          alertLargeSale,
          alertDailySummary: data.settings.alertDailySummary,
          alertWeeklySummary: data.settings.alertWeeklySummary,
        },
        actor,
      );
      await refresh();
      toast.success("Settings saved successfully.");
    } catch (caught) {
      toast.error(userFacingError(caught, "Settings could not be saved."));
    }
  }
  async function backup() {
    const file = await exportLocalBackup();
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `hardwarepro-backup-${format(new Date(), "yyyyMMdd")}.json`;
    link.click();
    await saveAppSettings({ ...data.settings, lastBackupAt: new Date().toISOString() }, actor);
    await refresh();
  }
  async function chooseSqliteBackup() {
    try {
      await enableSqliteBackup(loadLocalStore);
      toast.success("Automatic SQLite backup is enabled.");
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return;
      toast.error(userFacingError(caught, "The SQLite backup could not be enabled."));
    }
  }
  async function restoreSqliteBackup(file: File | undefined) {
    if (!file) return;
    try {
      const backupFile = await readSqliteBackup(file);
      await importLocalBackup(backupFile);
      await refresh();
      toast.success("SQLite backup restored successfully.");
    } catch (caught) {
      toast.error(userFacingError(caught, "The SQLite backup could not be restored."));
    }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {backupDue ? (
        <p className="rounded-md border bg-warning-muted px-3 py-2 text-sm">
          A full backup has not been saved in the last 7 days.
        </p>
      ) : null}
      {storagePersisted === false ? (
        <p className="rounded-md border bg-warning-muted px-3 py-2 text-sm">
          Persistent storage was not granted. The browser may clear local data under storage
          pressure.
        </p>
      ) : null}
      <form
        onSubmit={(event) => void save(event)}
        className="space-y-4 rounded-xl border bg-card p-4"
      >
        <div>
          <Label>Business name</Label>
          <Input name="companyName" className="mt-1" defaultValue={data.settings.companyName} />
          {errors["companyName"] ? (
            <p className="text-sm text-danger">{errors["companyName"]}</p>
          ) : null}
        </div>
        <div>
          <Label>Owner WhatsApp number</Label>
          <Input
            name="ownerPhone"
            className="mt-1"
            placeholder="+2547..."
            defaultValue={data.settings.ownerPhone}
          />
        </div>
        <div>
          <Label>Currency</Label>
          <Input name="currency" className="mt-1" defaultValue={data.settings.currency} />
        </div>
        <div>
          <Label>Large sale threshold</Label>
          <Input
            name="largeSaleThreshold"
            type="number"
            className="mt-1"
            defaultValue={fromMinorUnits(data.settings.largeSaleThreshold)}
          />
        </div>
        <label className="flex items-center justify-between text-sm">
          Dark mode <Switch checked={darkMode} onCheckedChange={setDarkMode} />
        </label>
        <label className="flex items-center justify-between text-sm">
          Low stock alerts <Switch checked={alertLowStock} onCheckedChange={setAlertLowStock} />
        </label>
        <label className="flex items-center justify-between text-sm">
          Out of stock alerts{" "}
          <Switch checked={alertOutOfStock} onCheckedChange={setAlertOutOfStock} />
        </label>
        <label className="flex items-center justify-between text-sm">
          Large sale alerts <Switch checked={alertLargeSale} onCheckedChange={setAlertLargeSale} />
        </label>
        <Button type="submit">Save settings</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void backup()}>
          Export backup
        </Button>
        <Label className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm">
          Import backup
          <input
            type="file"
            accept=".json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              void file
                .text()
                .then(JSON.parse)
                .then(importLocalBackup)
                .then(refresh)
                .then(() => toast.success("Backup restored."))
                .catch((caught: unknown) =>
                  toast.error(userFacingError(caught, "Backup restore failed.")),
                );
            }}
          />
        </Label>
        <Label className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm">
          Restore SQLite backup
          <Input
            type="file"
            accept=".sqlite3,.sqlite,.db"
            className="hidden"
            onChange={(event) => void restoreSqliteBackup(event.target.files?.[0])}
          />
        </Label>
        <Button
          variant="outline"
          onClick={() =>
            void recalculateStockFromLedger(actor).then((count) => {
              void refresh();
              toast.success(`Recalculation complete. ${count} item(s) repaired.`);
            })
          }
        >
          Recalculate stock from ledger
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            if (
              !window.confirm(
                "Clear demonstration transactions? Item quantities will not be rebuilt automatically.",
              )
            )
              return;
            void clearDemoMovements(actor).then(refresh);
          }}
        >
          Clear demonstration transactions
        </Button>
      </div>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Automatic SQLite backup</h2>
        <p className="text-sm text-muted-foreground">
          Keep a continuously updated SQLite copy in a folder you choose. This browser must remain
          allowed to write to the file.
        </p>
        {sqliteStatus.state === "error" ? (
          <p
            role="alert"
            className="rounded-md border border-danger/40 bg-danger-muted px-3 py-2 text-sm text-danger"
          >
            Backup problem: {sqliteStatus.error}
            {sqliteStatus.lastSavedAt
              ? ` Last successful save: ${format(new Date(sqliteStatus.lastSavedAt), "d MMM yyyy HH:mm:ss")}.`
              : ""}
          </p>
        ) : sqliteStatus.state === "saved" && sqliteStatus.lastSavedAt ? (
          <p className="text-sm">
            File: {sqliteStatus.fileName}. Last saved{" "}
            {format(new Date(sqliteStatus.lastSavedAt), "d MMM yyyy HH:mm:ss")}.
          </p>
        ) : sqliteStatus.state === "saving" ? (
          <p role="status" className="text-sm">
            Saving {sqliteStatus.fileName ?? "SQLite backup"}...
          </p>
        ) : sqliteStatus.state === "ready" ? (
          <p className="text-sm">
            File: {sqliteStatus.fileName}. Waiting for the first successful save.
          </p>
        ) : (
          <p className="text-sm">No automatic SQLite file is connected.</p>
        )}
        {supportsSqliteFileBackup() ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => void chooseSqliteBackup()}>
              {sqliteStatus.enabled
                ? "Choose or reconnect SQLite file"
                : "Choose SQLite backup file"}
            </Button>
            {sqliteStatus.enabled ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void flushSqliteBackup().then(() => {
                      const current = getSqliteBackupStatus();
                      if (current.state === "error")
                        toast.error(current.error ?? "SQLite backup failed.");
                      else toast.success("SQLite backup saved.");
                    })
                  }
                >
                  Save backup now
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void disableSqliteBackup().then(() =>
                      toast.success("Automatic SQLite backup disconnected."),
                    )
                  }
                >
                  Disconnect
                </Button>
              </>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-warning">
            This browser does not support direct local-file backups. Use Chrome or Edge on this
            device.
          </p>
        )}
      </section>
    </div>
  );
}

export function ScanScreen({
  onFound,
  onUnknown,
}: {
  onFound: (item: InventoryItem) => void;
  onUnknown: (code: string) => void;
}) {
  const { data } = useHardwarePro();
  const [code, setCode] = useState("");
  async function handle(value: string) {
    setCode(value);
    const match = data.items.find((item) => item.barcode === value || item.sku === value);
    if (match) onFound(match);
    else onUnknown(value);
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Scan</h1>
      <KeyboardScanField onScan={(value) => void handle(value)} />
      <CameraScanner onScan={(value) => void handle(value)} />
      {code ? <p className="text-sm text-muted-foreground">Last code: {code}</p> : null}
    </div>
  );
}

export function PendingOutboxBanner() {
  const { data } = useHardwarePro();
  const pending = data.messages.filter((message) => message.status === "pending");
  const [online, setOnline] = useState(navigator.onLine);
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
  if (!online || pending.length === 0) return null;
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-sm">
      Connection restored. {pending.length} message{pending.length === 1 ? " is" : "s are"} ready to
      send to the owner.
    </div>
  );
}

export { Shield };
