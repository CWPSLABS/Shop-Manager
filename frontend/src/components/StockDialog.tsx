import { useState } from "react"
import type { FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { adjustStockLocal, receiveUnitsLocal } from "@/lib/stock"
import type { Product } from "@/lib/types"

const splitSerials = (text: string) => text.split(/[\s,;]+/).filter(Boolean)

export default function StockDialog({
  product,
  current,
  onClose,
}: {
  product: Product | null
  current: number
  onClose: () => void
}) {
  const [mode, setMode] = useState<"receive" | "count">("receive")
  const [qty, setQty] = useState("")
  const [serialText, setSerialText] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  const tracked = product?.tracks_serials ?? false
  const serialCount = splitSerials(serialText).length

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!product) return
    setBusy(true)
    try {
      if (tracked) {
        const added = await receiveUnitsLocal(product.id, splitSerials(serialText), "purchase", note, product.name)
        toast.success(`Added ${added} unit${added === 1 ? "" : "s"}`)
      } else {
        const n = Number(qty)
        if (qty.trim() === "" || !Number.isInteger(n) || n < 0) {
          toast.error("Enter a whole number")
          return
        }
        const change = mode === "receive" ? n : n - current
        if (change === 0) {
          toast.error("Nothing to change")
          return
        }
        await adjustStockLocal(
          product.id,
          change,
          mode === "receive" ? "purchase" : "adjustment",
          note,
          product.name,
        )
        toast.success(mode === "receive" ? `Added ${n}` : `Stock set to ${n}`)
      }
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update stock")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={product !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{product?.name}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Current stock: {current}</p>
        <form onSubmit={submit} className="space-y-4">
          {tracked ? (
            <div className="space-y-1.5">
              <Label htmlFor="s-serials">Serial numbers / IMEIs (one per line)</Label>
              <textarea
                id="s-serials"
                className="min-h-32 w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-sm"
                value={serialText}
                onChange={(e) => setSerialText(e.target.value)}
                autoFocus
              />
              <p className="text-xs text-muted-foreground">{serialCount} to add</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={mode === "receive" ? "default" : "outline"}
                  onClick={() => setMode("receive")}
                >
                  Received
                </Button>
                <Button
                  type="button"
                  variant={mode === "count" ? "default" : "outline"}
                  onClick={() => setMode("count")}
                >
                  Set count
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-qty">
                  {mode === "receive" ? "Quantity received" : "Quantity on the shelf"}
                </Label>
                <Input
                  id="s-qty"
                  inputMode="numeric"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  autoFocus
                />
              </div>
            </>
          )}
          {(tracked || mode === "count") && (
            <div className="space-y-1.5">
              <Label htmlFor="s-note">Note (optional)</Label>
              <Input
                id="s-note"
                placeholder={tracked ? "Supplier, delivery..." : "Damaged, stock-take, miscount..."}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}