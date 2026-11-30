import { format, subDays } from "date-fns";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Clock3,
  MapPin,
  MessageSquare,
  PackageSearch,
  ScanLine,
  Search,
  Send,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { createOwnerMessage, setOwnerMessageStatus } from "@/db/hardwarepro";
import type { AppSection, OwnerMessage } from "@/db/types";
import { formatMoney, roundQuantity } from "@/lib/money";
import { canViewCosts } from "@/lib/local-auth";
import { inventoryValueMinor, rangeFromKey, stockStatus, visibleMovements } from "@/lib/reports";
import { userFacingError } from "@/lib/user-message";
import { formatDailySummary, formatRestockRequest, openWhatsApp } from "@/services/whatsappService";

const PIE_COLORS = ["#F97316", "#0F172A", "#64748B", "#16A34A", "#CA8A04", "#2563EB"];

export function DashboardScreen({
  onSection,
  onOpenItem,
  onDraftMessage,
}: {
  onSection?: (section: AppSection) => void;
  onOpenItem?: (itemId: string) => void;
  onDraftMessage?: (title: string, message: string) => void;
}) {
  const { data, user, refresh } = useHardwarePro();
  const [query, setQuery] = useState("");
  const [sendingMessageId, setSendingMessageId] = useState<string | null>(null);
  const [sendingSummary, setSendingSummary] = useState(false);
  if (!user) return null;
  const actor = user;
  const showCosts = canViewCosts(user.role);
  const items = data.items.filter((item) => !item.archived);
  const movements = visibleMovements(data.movements, user.role, user.id);
  const today = rangeFromKey("today");
  const todayMoves = movements.filter((movement) => {
    const time = new Date(movement.date).getTime();
    return time >= today.start.getTime() && time <= today.end.getTime();
  });
  const receivedToday = todayMoves.filter((movement) => movement.type === "in");
  const soldToday = todayMoves.filter((movement) => movement.type === "out");
  const lowStock = items.filter((item) => stockStatus(item) !== "in");
  const pendingMessages = data.messages
    .filter((message) => message.status === "pending")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const todaySales = soldToday.reduce((sum, movement) => sum + movement.total, 0);
  const recentEntries = [...todayMoves].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const searchResults = normalizedQuery
    ? items
        .filter((item) =>
          [item.name, item.sku, item.barcode ?? ""].some((value) =>
            value.toLocaleLowerCase().includes(normalizedQuery),
          ),
        )
        .slice(0, 6)
    : [];
  const value = inventoryValueMinor(items);

  const categoryCounts = items.reduce<Record<string, number>>((acc, item) => {
    acc[item.category] = (acc[item.category] ?? 0) + 1;
    return acc;
  }, {});
  const categoryData = Object.entries(categoryCounts).map(([name, value]) => ({ name, value }));

  const soldByItem = movements
    .filter((movement) => movement.type === "out")
    .reduce<Record<string, number>>((acc, movement) => {
      acc[movement.itemName] = (acc[movement.itemName] ?? 0) + movement.quantity;
      return acc;
    }, {});
  const topMoving = Object.entries(soldByItem)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, qty]) => ({ name, qty }));

  const days = Array.from({ length: 30 }, (_, index) => subDays(new Date(), 29 - index));
  const movementChart = days.map((day) => {
    const key = format(day, "yyyy-MM-dd");
    const dayMoves = movements.filter(
      (movement) => format(new Date(movement.date), "yyyy-MM-dd") === key,
    );
    return {
      day: format(day, "d MMM"),
      in: dayMoves
        .filter((movement) => movement.type === "in")
        .reduce((sum, movement) => sum + movement.quantity, 0),
      out: dayMoves
        .filter((movement) => movement.type === "out")
        .reduce((sum, movement) => sum + movement.quantity, 0),
    };
  });

  const monthSales = days.map((day) => {
    const key = format(day, "yyyy-MM-dd");
    const total = movements
      .filter(
        (movement) =>
          movement.type === "out" && format(new Date(movement.date), "yyyy-MM-dd") === key,
      )
      .reduce((sum, movement) => sum + movement.total, 0);
    return { day: format(day, "d MMM"), total };
  });

  if (user.role === "worker") {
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

    async function sendDailySummary() {
      setSendingSummary(true);
      const body = formatDailySummary({
        receivedQty: receivedToday.reduce((sum, movement) => sum + movement.quantity, 0),
        soldQty: soldToday.reduce((sum, movement) => sum + movement.quantity, 0),
        salesValueLabel: formatMoney(todaySales, data.settings.currency),
        entries: todayMoves.length,
        workerName: actor.displayName,
        dateLabel: format(new Date(), "d MMMM yyyy"),
      });
      try {
        const message = await createOwnerMessage("Daily summary", body, actor);
        if (
          navigator.onLine &&
          data.settings.ownerPhone &&
          openWhatsApp(data.settings.ownerPhone, body)
        ) {
          await setOwnerMessageStatus(message.id, "sent", actor);
          toast.success("WhatsApp opened with today's summary.");
        } else {
          toast.success("Daily summary saved as a pending message.");
        }
        await refresh();
      } catch (caught) {
        toast.error(userFacingError(caught, "The daily summary could not be prepared."));
      } finally {
        setSendingSummary(false);
      }
    }

    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold">Home</h1>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Stat
            label="Items received today"
            value={String(receivedToday.reduce((sum, movement) => sum + movement.quantity, 0))}
          />
          <Stat
            label="Items sold today"
            value={String(soldToday.reduce((sum, movement) => sum + movement.quantity, 0))}
          />
          <Stat label="Entries today" value={String(todayMoves.length)} />
          <Stat label="Sales today" value={formatMoney(todaySales, data.settings.currency)} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Button className="h-16 justify-start text-base" onClick={() => onSection?.("stock-out")}>
            <ArrowUpFromLine className="h-5 w-5" />
            Record sale
          </Button>
          <Button
            className="h-16 justify-start text-base"
            variant="secondary"
            onClick={() => onSection?.("stock-in")}
          >
            <ArrowDownToLine className="h-5 w-5" />
            Receive stock
          </Button>
          <Button
            className="h-16 justify-start text-base"
            variant="outline"
            onClick={() => onSection?.("scan")}
          >
            <ScanLine className="h-5 w-5" />
            Scan item
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackageSearch className="h-5 w-5" />
              Find an item
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                aria-label="Search items by name, SKU, or barcode"
                placeholder="Search name, SKU, or barcode"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {normalizedQuery && searchResults.length === 0 ? (
              <p className="text-sm text-muted-foreground">No matching items found.</p>
            ) : null}
            {searchResults.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenItem?.(item.id)}
                className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-left hover:bg-muted/50"
              >
                <span className="min-w-36 flex-1">
                  <span className="block font-medium">{item.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {item.sku}
                    {item.barcode ? ` · ${item.barcode}` : ""}
                  </span>
                </span>
                <span className="text-sm">
                  {formatMoney(item.sellingPrice, data.settings.currency)}
                </span>
                <span className="text-sm">
                  {roundQuantity(item.quantity)} {item.unit}
                </span>
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="h-4 w-4" />
                  {item.shelfLocation || "No shelf set"}
                </span>
              </button>
            ))}
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock3 className="h-5 w-5" />
                Today's recent entries
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No entries recorded today.</p>
              ) : (
                <ul className="space-y-3">
                  {recentEntries.map((movement) => {
                    const kind =
                      movement.type === "in"
                        ? "Received"
                        : movement.type === "out"
                          ? "Sold"
                          : "Adjusted";
                    return (
                      <li
                        key={movement.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 last:border-0 last:pb-0"
                      >
                        <div>
                          <p className="font-medium">{movement.itemName}</p>
                          <p className="text-xs text-muted-foreground">
                            {format(new Date(movement.date), "h:mm a")} · {kind}{" "}
                            {roundQuantity(movement.quantity)}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            onDraftMessage?.(
                              `Review entry: ${movement.itemName}`,
                              [
                                "Please review this entry and advise whether it should be voided.",
                                `Item: ${movement.itemName} (${movement.sku})`,
                                `Type: ${kind}`,
                                `Quantity: ${roundQuantity(movement.quantity)}`,
                                `Time: ${format(new Date(movement.date), "h:mm a")}`,
                                movement.reference ? `Reference: ${movement.reference}` : "",
                              ]
                                .filter(Boolean)
                                .join("\n"),
                            )
                          }
                        >
                          <MessageSquare className="h-4 w-4" />
                          Ask admin to review
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TriangleAlert className="h-5 w-5" />
                Low stock ({lowStock.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {lowStock.length === 0 ? (
                <p className="text-sm text-muted-foreground">No low-stock items right now.</p>
              ) : (
                <ul className="space-y-2">
                  {lowStock.slice(0, 6).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate font-medium">{item.name}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {roundQuantity(item.quantity)} {item.unit} ·{" "}
                        {item.shelfLocation || "No shelf set"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {lowStock.length > 6 ? (
                <p className="text-xs text-muted-foreground">
                  Showing 6 of {lowStock.length} items.
                </p>
              ) : null}
              <Button
                className="w-full"
                variant="outline"
                disabled={lowStock.length === 0}
                onClick={() =>
                  onDraftMessage?.(
                    "Restock request",
                    formatRestockRequest(lowStock, actor.displayName),
                  )
                }
              >
                <Send className="h-4 w-4" />
                Send restock request
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                Pending messages ({pendingMessages.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {pendingMessages.length === 0 ? (
                <p className="text-sm text-muted-foreground">No messages waiting to send.</p>
              ) : (
                pendingMessages.slice(0, 4).map((message) => (
                  <div
                    key={message.id}
                    className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{message.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{message.message}</p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void sendPendingMessage(message)}
                      disabled={sendingMessageId !== null}
                    >
                      {sendingMessageId === message.id ? "Opening…" : "Send now"}
                    </Button>
                  </div>
                ))
              )}
              {pendingMessages.length > 4 ? (
                <p className="text-xs text-muted-foreground">
                  {pendingMessages.length - 4} more pending message(s) in Send.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>End of day</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Prepare today's received and sold quantities and entry count for the owner.
              </p>
              <Button
                className="w-full"
                onClick={() => void sendDailySummary()}
                disabled={sendingSummary}
              >
                <Send className="h-4 w-4" />
                {sendingSummary ? "Preparing summary…" : "Send daily summary"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Boxes} label="Active items" value={String(items.length)} />
        <Stat icon={TriangleAlert} label="Low or out of stock" value={String(lowStock.length)} />
        <Stat
          icon={ArrowDownToLine}
          label="Received today"
          value={String(receivedToday.reduce((s, m) => s + m.quantity, 0))}
        />
        <Stat
          icon={ArrowUpFromLine}
          label="Sold today"
          value={String(soldToday.reduce((s, m) => s + m.quantity, 0))}
        />
      </div>
      {showCosts ? (
        <Card>
          <CardHeader>
            <CardTitle>Stock value</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {formatMoney(value, data.settings.currency)}
          </CardContent>
        </Card>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top-moving items</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topMoving}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" hide />
                <YAxis />
                <Tooltip />
                <Bar dataKey="qty" fill="#F97316" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Items by category</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={40}
                  outerRadius={80}
                >
                  {categoryData.map((entry, index) => (
                    <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>30-day movement</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={movementChart}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="day" hide />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="in" stroke="#16A34A" dot={false} />
                <Line type="monotone" dataKey="out" stroke="#F97316" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        {showCosts ? (
          <Card>
            <CardHeader>
              <CardTitle>Sales value (30 days)</CardTitle>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthSales}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="day" hide />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="total" fill="#0F172A" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon?: typeof Boxes }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-5">
        {Icon ? <Icon className="h-5 w-5 text-primary" /> : null}
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-xl font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
