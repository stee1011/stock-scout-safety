import { format, subDays } from "date-fns";
import { ArrowDownToLine, ArrowUpFromLine, Boxes, TriangleAlert } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { formatMoney } from "@/lib/money";
import { canViewCosts } from "@/lib/local-auth";
import { inventoryValueMinor, rangeFromKey, stockStatus, visibleMovements } from "@/lib/reports";

const PIE_COLORS = ["#F97316", "#0F172A", "#64748B", "#16A34A", "#CA8A04", "#2563EB"];

export function DashboardScreen() {
  const { data, user } = useHardwarePro();
  if (!user) return null;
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
    const dayMoves = movements.filter((movement) => format(new Date(movement.date), "yyyy-MM-dd") === key);
    return {
      day: format(day, "d MMM"),
      in: dayMoves.filter((movement) => movement.type === "in").reduce((sum, movement) => sum + movement.quantity, 0),
      out: dayMoves.filter((movement) => movement.type === "out").reduce((sum, movement) => sum + movement.quantity, 0),
    };
  });

  const monthSales = days.map((day) => {
    const key = format(day, "yyyy-MM-dd");
    const total = movements
      .filter((movement) => movement.type === "out" && format(new Date(movement.date), "yyyy-MM-dd") === key)
      .reduce((sum, movement) => sum + movement.total, 0);
    return { day: format(day, "d MMM"), total };
  });

  if (user.role === "worker") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Home</h1>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Items received today" value={String(receivedToday.reduce((sum, movement) => sum + movement.quantity, 0))} />
          <Stat label="Items sold today" value={String(soldToday.reduce((sum, movement) => sum + movement.quantity, 0))} />
          <Stat label="Entries today" value={String(todayMoves.length)} />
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
        <Stat icon={ArrowDownToLine} label="Received today" value={String(receivedToday.reduce((s, m) => s + m.quantity, 0))} />
        <Stat icon={ArrowUpFromLine} label="Sold today" value={String(soldToday.reduce((s, m) => s + m.quantity, 0))} />
      </div>
      {showCosts ? (
        <Card>
          <CardHeader>
            <CardTitle>Stock value</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{formatMoney(value, data.settings.currency)}</CardContent>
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
                <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={40} outerRadius={80}>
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
