import { useMemo, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { createReturnLocal } from "@/lib/returns"
import type { RefundMethod, Sale } from "@/lib/types"
import { cn } from "@/lib/utils"

// Mount it with key={sale.id} so the form starts fresh for each sale
export default function ReturnDialog({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const [qty, setQty] = useState<Record<number, number>>({})
  const [restock, setRestock] = useState<Record<number, boolean>>({})
  const [method, setMethod] = useState<RefundMethod>(() =>
    sale?.customer_id ? "debt" : sale?.payment_method === "momo" ? "momo" : "cash",
  )
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  const prior = useLiveQuery(
    async () => (sale ? db.returns.where("sale_id").equals(sale.id).toArray() : []),
    [sale?.id],
  )
  const done = useMemo(() => {
    const m = new Map<number, number>()
    for (const r of prior ?? []) {
      for (const it of r.items) m.set(it.item_index, (m.get(it.item_index) ?? 0) + it.quantity)
    }
    return m
  }, [prior])

  const methods: { value: RefundMethod; label: string }[] = sale?.customer_id
    ? [
        { value: "debt", label: "Off debt" },
        { value: "cash", label: "Cash" },
        { value: "momo", label: "MoMo" },
      ]
    : [
        { value: "cash", label: "Cash" },
        { value: "momo", label: "MoMo" },
      ]

  const refund = sale
    ? sale.items.reduce((s, it, idx) => s + it.unit_price_pesewas * (qty[idx] ?? 0), 0)
    : 0

  const setQ = (idx: number, n: number) => setQty((p) => ({ ...p, [idx]: Math.max(0, n) }))

  async function submit() {
    if (!sale) return
    setBusy(true)
    try {
      const lines = Object.entries(qty)
        .filter(([, n]) => n > 0)
        .map(([i, n]) => ({ item_index: Number(i), quantity: n, restock: restock[Number(i)] ?? true }))
      await createReturnLocal(sale, lines, method, note)
      toast.success(`Return recorded · refund ${formatMoney(refund)}`)
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the return")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={sale !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Return · {sale?.receipt_no}</DialogTitle>
        </DialogHeader>

        <ul className="divide-y rounded-lg border">
          {sale?.items.map((it, idx) => {
            const left = it.quantity - (done.get(idx) ?? 0)
            const q = qty[idx] ?? 0
            return (
              <li key={idx} className="space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{it.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {it.serials?.length ? `S/N ${it.serials.join(", ")} · ` : ""}
                      {formatMoney(it.unit_price_pesewas)} each ·{" "}
                      {left > 0 ? `${left} can be returned` : "already returned"}
                    </p>
                  </div>
                  {left > 0 && (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" disabled={q <= 0} onClick={() => setQ(idx, q - 1)}>
                        −
                      </Button>
                      <span className="w-5 text-center text-sm">{q}</span>
                      <Button size="sm" variant="outline" disabled={q >= left} onClick={() => setQ(idx, q + 1)}>
                        +
                      </Button>
                    </div>
                  )}
                </div>
                {q > 0 && (
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={restock[idx] ?? true}
                      onChange={(e) => setRestock((p) => ({ ...p, [idx]: e.target.checked }))}
                    />
                    Put back in stock (untick if it's damaged)
                  </label>
                )}
              </li>
            )
          })}
        </ul>

        <div className="space-y-1.5">
          <Label>Refund as</Label>
          <div className={cn("grid gap-2", methods.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
            {methods.map((m) => (
              <Button
                key={m.value}
                type="button"
                variant={method === m.value ? "default" : "outline"}
                onClick={() => setMethod(m.value)}
              >
                {m.label}
              </Button>
            ))}
          </div>
          {sale?.customer_id && (
            <p className="text-xs text-muted-foreground">
              Choose "Off debt" if the customer hasn't paid for these items yet.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="r-note">Reason (optional)</Label>
          <Input
            id="r-note"
            placeholder="Faulty, wrong item, changed mind..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between text-lg font-semibold">
          <span>Refund</span>
          <span>{formatMoney(refund)}</span>
        </div>

        <Button className="w-full" size="lg" disabled={busy || refund <= 0} onClick={submit}>
          {busy ? "Saving..." : `Confirm return · ${formatMoney(refund)}`}
        </Button>
      </DialogContent>
    </Dialog>
  )
}