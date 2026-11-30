import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { CameraScanner, KeyboardScanField } from "@/components/hardwarepro/scan-tools";
import { WhatsAppPrompt } from "@/components/hardwarepro/whatsapp-prompt";
import { useHardwarePro } from "@/components/hardwarepro-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { findItemByBarcode, recordStockMovements } from "@/db/hardwarepro";
import type { InventoryItem, MovementType } from "@/db/types";
import { formatMoney, lineTotalMinor, roundQuantity, toMinorUnits } from "@/lib/money";
import { userFacingError } from "@/lib/user-message";
import { formatMovementMessage } from "@/services/whatsappService";
import { canViewCosts } from "@/lib/local-auth";

interface CartLine {
  key: string;
  item: InventoryItem;
  quantity: number;
  unitPriceMajor: number;
}

export function StockScreen({
  type,
  onUnknownBarcode,
}: {
  type: MovementType;
  onUnknownBarcode: (code: string) => void;
}) {
  const { data, user, refresh } = useHardwarePro();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [party, setParty] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [reason, setReason] = useState("");
  const [prompt, setPrompt] = useState<string | null>(null);
  const showCosts = user ? canViewCosts(user.role) : false;

  const title = type === "in" ? "Stock In" : type === "out" ? "Stock Out" : "Adjustments";

  const items = useMemo(() => data.items.filter((item) => !item.archived), [data.items]);
  const running = lines.reduce(
    (sum, line) => sum + lineTotalMinor(line.quantity, toMinorUnits(line.unitPriceMajor)),
    0,
  );

  function addItem(item: InventoryItem) {
    setLines((current) => {
      if (current.some((line) => line.item.id === item.id)) return current;
      const major =
        type === "out" ? item.sellingPrice / 100 : type === "in" ? item.costPrice / 100 : 0;
      return [
        ...current,
        {
          key: crypto.randomUUID(),
          item,
          quantity: type === "adjust" ? 0 : 1,
          unitPriceMajor: showCosts || type === "out" ? major : item.sellingPrice / 100,
        },
      ];
    });
  }

  async function onScan(code: string) {
    const match = await findItemByBarcode(code);
    if (match && !match.archived) {
      addItem(match);
      toast.success(`${match.name} added to the list.`);
      return;
    }
    if (type === "in") onUnknownBarcode(code);
    else toast.error("No item matches that barcode.");
  }

  async function save() {
    if (!user) return;
    if (lines.length === 0) {
      toast.error("Add at least one item before saving.");
      return;
    }
    try {
      const isoDate = new Date(date).toISOString();
      const recorded = await recordStockMovements(
        lines.map((line) => {
          const payload = {
            itemId: line.item.id,
            type,
            quantity: roundQuantity(line.quantity),
            unitPrice: toMinorUnits(line.unitPriceMajor),
            counterparty: party,
            reference,
            date: isoDate,
          };
          return type === "adjust" ? { ...payload, reason } : payload;
        }),
        user,
      );
      await refresh();
      toast.success(type === "in" ? "Stock received successfully." : type === "out" ? "Sale recorded successfully." : "Adjustment posted successfully.");
      const first = recorded[0];
      if (first && (type === "in" || type === "out")) {
        setPrompt(formatMovementMessage(first, user.displayName));
      }
      setLines([]);
      setReference("");
    } catch (caught) {
      toast.error(userFacingError(caught, "The stock movement could not be saved."));
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <Label>{type === "out" ? "Customer or purpose" : type === "in" ? "Supplier" : "Reference party"}</Label>
          <Input className="mt-1" value={party} onChange={(event) => setParty(event.target.value)} />
        </div>
        <div>
          <Label>Reference</Label>
          <Input className="mt-1" value={reference} onChange={(event) => setReference(event.target.value)} />
        </div>
        <div>
          <Label>Date</Label>
          <Input className="mt-1" type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        {type === "adjust" ? (
          <div>
            <Label>Reason</Label>
            <Input className="mt-1" value={reason} onChange={(event) => setReason(event.target.value)} required />
          </div>
        ) : null}
      </div>
      <KeyboardScanField onScan={(code) => void onScan(code)} />
      <CameraScanner onScan={(code) => void onScan(code)} />
      <div className="flex flex-wrap gap-2">
        <select
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
          defaultValue=""
          onChange={(event) => {
            const item = items.find((candidate) => candidate.id === event.target.value);
            if (item) addItem(item);
            event.currentTarget.value = "";
          }}
        >
          <option value="">Add item from catalogue</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({roundQuantity(item.quantity)} {item.unit})
            </option>
          ))}
        </select>
        <Button type="button" variant="outline" onClick={() => setLines([])}>
          Clear list
        </Button>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/60 text-left">
            <tr>
              <th className="px-3 py-2">Item</th>
              <th className="px-3 py-2">Qty</th>
              <th className="px-3 py-2">{type === "out" ? "Unit price" : "Unit cost"}</th>
              <th className="px-3 py-2">Line total</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.key} className="border-t">
                <td className="px-3 py-2">
                  <div className="font-medium">{line.item.name}</div>
                  <div className="text-xs text-muted-foreground">On hand {roundQuantity(line.item.quantity)}</div>
                </td>
                <td className="px-3 py-2">
                  <Input
                    type="number"
                    step="0.001"
                    value={line.quantity}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((candidate) =>
                          candidate.key === line.key
                            ? { ...candidate, quantity: Number(event.target.value) }
                            : candidate,
                        ),
                      )
                    }
                  />
                </td>
                <td className="px-3 py-2">
                  <Input
                    type="number"
                    step="0.01"
                    value={line.unitPriceMajor}
                    disabled={type === "out" && !showCosts ? false : type !== "in" && type !== "out" && !showCosts}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((candidate) =>
                          candidate.key === line.key
                            ? { ...candidate, unitPriceMajor: Number(event.target.value) }
                            : candidate,
                        ),
                      )
                    }
                  />
                </td>
                <td className="px-3 py-2">
                  {formatMoney(lineTotalMinor(line.quantity, toMinorUnits(line.unitPriceMajor)), data.settings.currency)}
                </td>
                <td className="px-3 py-2">
                  <Button variant="outline" size="icon" onClick={() => setLines((current) => current.filter((candidate) => candidate.key !== line.key))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Running total</p>
        <p className="text-lg font-semibold">{formatMoney(running, data.settings.currency)}</p>
      </div>
      <Button className="h-11 w-full sm:w-auto" onClick={() => void save()}>
        <Plus className="h-4 w-4" />
        Save {title.toLowerCase()}
      </Button>
      {prompt ? <WhatsAppPrompt title={title} message={prompt} onClose={() => setPrompt(null)} /> : null}
    </div>
  );
}
