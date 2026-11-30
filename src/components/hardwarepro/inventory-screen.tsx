import { Archive, LayoutGrid, List, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/hardwarepro/empty-state";
import { CameraScanner, KeyboardScanField } from "@/components/hardwarepro/scan-tools";
import { StockBadge } from "@/components/hardwarepro/stock-badge";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { archiveInventoryItem, findItemByBarcode, saveInventoryItem } from "@/db/hardwarepro";
import type { AppSection, InventoryItem, ItemUnit } from "@/db/types";
import { generateCode128Value } from "@/lib/barcode";
import { canViewCosts } from "@/lib/local-auth";
import { formatMoney, roundQuantity, toMinorUnits } from "@/lib/money";
import { resizeImageFile } from "@/lib/photo";
import { itemSchema } from "@/lib/schemas";
import { userFacingError } from "@/lib/user-message";
import { stockStatus } from "@/lib/reports";

const UNITS: ItemUnit[] = ["pieces", "bags", "kg", "litres", "boxes", "metres"];

export function InventoryScreen({
  onOpenItem,
  prefillBarcode,
}: {
  onOpenItem: (id: string) => void;
  prefillBarcode?: string;
}) {
  const { data, user, refresh } = useHardwarePro();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [cards, setCards] = useState(false);
  const [showForm, setShowForm] = useState(Boolean(prefillBarcode));
  const [editing, setEditing] = useState<InventoryItem | undefined>(undefined);
  const showCosts = user ? canViewCosts(user.role) : false;

  const rows = useMemo(() => {
    let list = data.items.filter((item) => !item.archived);
    if (query.trim()) {
      const needle = query.trim().toLocaleLowerCase();
      list = list.filter(
        (item) =>
          item.name.toLocaleLowerCase().includes(needle) ||
          item.sku.toLocaleLowerCase().includes(needle) ||
          (item.barcode ?? "").toLocaleLowerCase().includes(needle),
      );
    }
    if (category !== "all") list = list.filter((item) => item.category === category);
    if (status !== "all") list = list.filter((item) => stockStatus(item) === status);
    list = [...list].sort((a, b) => {
      if (sort === "qty") return a.quantity - b.quantity;
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [category, data.items, query, sort, status]);

  const pageSize = 8;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);

  async function onScan(code: string) {
    const match = await findItemByBarcode(code);
    if (match) {
      onOpenItem(match.id);
      toast.success("Item selected from barcode.");
      return;
    }
    setEditing(undefined);
    setShowForm(true);
    toast.success("Unknown barcode. Complete the new item form.");
    setPrefill(code);
  }

  const [prefill, setPrefill] = useState(prefillBarcode ?? "");

  async function onArchive(item: InventoryItem) {
    if (!user) return;
    if (!window.confirm(`Archive ${item.name}? Historical records will be kept.`)) return;
    try {
      await archiveInventoryItem(item.id, user);
      await refresh();
      toast.success("Item archived successfully.");
    } catch (caught) {
      toast.error(userFacingError(caught, "The item could not be archived."));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Inventory</h1>
        <div className="flex gap-2">
          <Button variant={cards ? "default" : "outline"} onClick={() => setCards(true)} aria-label="Card view">
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button variant={!cards ? "default" : "outline"} onClick={() => setCards(false)} aria-label="Table view">
            <List className="h-4 w-4" />
          </Button>
          <Button
            onClick={() => {
              setEditing(undefined);
              setPrefill("");
              setShowForm(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add item
          </Button>
        </div>
      </div>
      <div className="grid gap-2 md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search name, SKU, or barcode" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
        </div>
        <Select value={category} onValueChange={(value) => { setCategory(value); setPage(1); }}>
          <SelectTrigger aria-label="Filter category"><SelectValue placeholder="Category" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {data.settings.categories.map((name) => (
              <SelectItem key={name} value={name}>{name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}>
          <SelectTrigger aria-label="Filter status"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="in">In stock</SelectItem>
            <SelectItem value="low">Low stock</SelectItem>
            <SelectItem value="out">Out of stock</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger className="w-40" aria-label="Sort"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="name">Sort by name</SelectItem>
            <SelectItem value="qty">Sort by quantity</SelectItem>
          </SelectContent>
        </Select>
        <div className="min-w-[220px] flex-1">
          <KeyboardScanField onScan={(code) => void onScan(code)} />
        </div>
      </div>
      <CameraScanner onScan={(code) => void onScan(code)} />

      {visible.length === 0 ? (
        <EmptyState icon={Search} title="No items match" message="Adjust the filters or add a new catalogue item." action={<Button onClick={() => setShowForm(true)}>Add item</Button>} />
      ) : cards ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => (
            <Card key={item.id} className="cursor-pointer" onClick={() => onOpenItem(item.id)}>
              <CardContent className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{item.name}</h3>
                  <StockBadge item={item} />
                </div>
                <p className="text-sm text-muted-foreground">{item.sku} {item.barcode ? `| ${item.barcode}` : ""}</p>
                <p className="text-sm">{roundQuantity(item.quantity)} {item.unit}</p>
                {showCosts ? <p className="text-sm">{formatMoney(item.sellingPrice, data.settings.currency)}</p> : <p className="text-sm">{formatMoney(item.sellingPrice, data.settings.currency)}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">SKU</th>
                <th className="px-3 py-2">Qty</th>
                {showCosts ? <th className="px-3 py-2">Cost</th> : null}
                <th className="px-3 py-2">Price</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id} className="border-t">
                  <td className="px-3 py-2">
                    <button className="text-left font-medium hover:underline" onClick={() => onOpenItem(item.id)}>{item.name}</button>
                    <div className="text-xs text-muted-foreground">{item.category}</div>
                  </td>
                  <td className="px-3 py-2">{item.sku}</td>
                  <td className="px-3 py-2">{roundQuantity(item.quantity)} {item.unit}</td>
                  {showCosts ? <td className="px-3 py-2">{formatMoney(item.costPrice, data.settings.currency)}</td> : null}
                  <td className="px-3 py-2">{formatMoney(item.sellingPrice, data.settings.currency)}</td>
                  <td className="px-3 py-2"><StockBadge item={item} /></td>
                  <td className="px-3 py-2">
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => { setEditing(item); setShowForm(true); }}>Edit</Button>
                      {user?.role === "admin" ? (
                        <Button size="sm" variant="outline" onClick={() => void onArchive(item)}>
                          <Archive className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between text-sm">
        <p>{rows.length} item(s)</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <span className="px-2 py-1">Page {page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>
      </div>
      {showForm && user ? (
        <ItemForm
          {...(editing ? { item: editing } : {})}
          {...(prefill ? { barcode: prefill } : {})}
          onClose={() => setShowForm(false)}
          onSaved={async (id) => {
            await refresh();
            setShowForm(false);
            onOpenItem(id);
          }}
        />
      ) : null}
    </div>
  );
}

function ItemForm({
  item,
  barcode,
  onClose,
  onSaved,
}: {
  item?: InventoryItem;
  barcode?: string;
  onClose: () => void;
  onSaved: (id: string) => Promise<void>;
}) {
  const { data, user } = useHardwarePro();
  const showCosts = user ? canViewCosts(user.role) : false;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState(item?.photo ?? "");
  const [busy, setBusy] = useState(false);

  if (!user) return null;
  const actor = user;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = itemSchema.safeParse({
      name: form.get("name"),
      sku: form.get("sku") || undefined,
      barcode: form.get("barcode") || undefined,
      category: form.get("category"),
      unit: form.get("unit"),
      costPrice: form.get("costPrice") || 0,
      sellingPrice: form.get("sellingPrice"),
      quantity: form.get("quantity"),
      reorderLevel: form.get("reorderLevel"),
      supplier: form.get("supplier") ?? "",
      shelfLocation: form.get("shelfLocation") ?? "",
      notes: form.get("notes") ?? "",
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0] ?? "form")] = issue.message;
      setErrors(next);
      return;
    }
    if (!showCosts && !item) parsed.data.costPrice = parsed.data.sellingPrice;
    setBusy(true);
    try {
      const payload = {
        ...parsed.data,
        costPrice: toMinorUnits(parsed.data.costPrice),
        sellingPrice: toMinorUnits(parsed.data.sellingPrice),
        quantity: roundQuantity(parsed.data.quantity),
        barcode: parsed.data.barcode || generateCode128Value(parsed.data.sku || parsed.data.name),
        sku: parsed.data.sku ?? "",
      };
      const saved = await saveInventoryItem(
        item ? { ...payload, id: item.id } : payload,
        actor,
      );
      toast.success(item ? "Item updated successfully." : "Item saved successfully.");
      await onSaved(saved.id);
    } catch (caught) {
      toast.error(userFacingError(caught, "The item could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <form onSubmit={(event) => void onSubmit(event)} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border bg-card p-5 shadow-lg">
        <h2 className="text-lg font-semibold">{item ? "Edit item" : "Add item"}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Name" error={errors["name"]}><Input name="name" defaultValue={item?.name} /></Field>
          <Field label="SKU" error={errors["sku"]}><Input name="sku" defaultValue={item?.sku} /></Field>
          <Field label="Barcode" error={errors["barcode"]}><Input name="barcode" defaultValue={item?.barcode ?? barcode} /></Field>
          <Field label="Category" error={errors["category"]}>
            <select name="category" defaultValue={item?.category ?? data.settings.categories[0]} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
              {data.settings.categories.map((name) => <option key={name}>{name}</option>)}
            </select>
          </Field>
          <Field label="Unit" error={errors["unit"]}>
            <select name="unit" defaultValue={item?.unit ?? "pieces"} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm">
              {UNITS.map((name) => <option key={name}>{name}</option>)}
            </select>
          </Field>
          {showCosts ? (
            <Field label="Cost price" error={errors["costPrice"]}>
              <Input name="costPrice" type="number" step="0.01" defaultValue={item ? item.costPrice / 100 : 0} />
            </Field>
          ) : <input type="hidden" name="costPrice" defaultValue={item ? item.costPrice / 100 : 0} />}
          <Field label="Selling price" error={errors["sellingPrice"]}>
            <Input name="sellingPrice" type="number" step="0.01" defaultValue={item ? item.sellingPrice / 100 : 0} />
          </Field>
          <Field label="Quantity" error={errors["quantity"]}>
            <Input name="quantity" type="number" step="0.001" defaultValue={item?.quantity ?? 0} />
          </Field>
          <Field label="Reorder level" error={errors["reorderLevel"]}>
            <Input name="reorderLevel" type="number" step="0.001" defaultValue={item?.reorderLevel ?? 0} />
          </Field>
          <Field label="Supplier"><Input name="supplier" defaultValue={item?.supplier} /></Field>
          <Field label="Location"><Input name="shelfLocation" defaultValue={item?.shelfLocation} /></Field>
          <div className="sm:col-span-2">
            <Field label="Notes"><Input name="notes" defaultValue={item?.notes} /></Field>
          </div>
          <div className="sm:col-span-2">
            <Label>Photo</Label>
            <Input
              className="mt-1"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                void resizeImageFile(file).then(setPhoto).catch(() => toast.error("The photo could not be processed."));
              }}
            />
            {photo ? <img src={photo} alt="Item" className="mt-2 h-24 rounded-md object-cover" /> : null}
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>Save item</Button>
        </div>
      </form>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string | undefined; children: React.ReactNode }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="mt-1">{children}</div>
      {error ? <p className="mt-1 text-sm text-danger">{error}</p> : null}
    </div>
  );
}

export function ItemDetailScreen({ itemId, onBack, onSection }: { itemId: string; onBack: () => void; onSection: (section: AppSection) => void }) {
  const { data, user } = useHardwarePro();
  const item = data.items.find((candidate) => candidate.id === itemId);
  const showCosts = user ? canViewCosts(user.role) : false;
  if (!item) {
    return <EmptyState icon={Search} title="Item not found" message="It may have been archived or removed from this device." action={<Button onClick={onBack}>Back to inventory</Button>} />;
  }
  const history = data.movements.filter((movement) => movement.itemId === item.id);
  return (
    <div className="space-y-4">
      <Button variant="outline" onClick={onBack}>Back</Button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{item.name}</h1>
          <p className="text-sm text-muted-foreground">{item.sku} {item.barcode ? `| ${item.barcode}` : ""}</p>
          <div className="mt-2"><StockBadge item={item} /></div>
        </div>
        {item.photo ? <img src={item.photo} alt={item.name} className="h-28 rounded-lg object-cover" /> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Quantity</p><p className="text-lg font-semibold">{roundQuantity(item.quantity)} {item.unit}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Selling price</p><p className="text-lg font-semibold">{formatMoney(item.sellingPrice, data.settings.currency)}</p></CardContent></Card>
        {showCosts ? <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Cost</p><p className="text-lg font-semibold">{formatMoney(item.costPrice, data.settings.currency)}</p></CardContent></Card> : null}
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Location</p><p className="text-lg font-semibold">{item.shelfLocation || "-"}</p></CardContent></Card>
      </div>
      <div className="flex gap-2">
        <Button onClick={() => onSection("stock-in")}>Stock in</Button>
        <Button variant="outline" onClick={() => onSection("stock-out")}>Stock out</Button>
      </div>
      <h2 className="text-lg font-semibold">Movement history</h2>
      {history.length === 0 ? (
        <EmptyState icon={List} title="No movements yet" message="Receipts, sales, and adjustments for this item will appear here." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Qty</th><th className="px-3 py-2">Party</th><th className="px-3 py-2">Recorded by</th></tr></thead>
            <tbody>
              {history.map((movement) => (
                <tr key={movement.id} className="border-t">
                  <td className="px-3 py-2">{new Date(movement.date).toLocaleString()}</td>
                  <td className="px-3 py-2">{movement.type}</td>
                  <td className="px-3 py-2">{movement.quantity}</td>
                  <td className="px-3 py-2">{movement.counterparty}</td>
                  <td className="px-3 py-2">{movement.userName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
