import { useState } from "react"
import type { FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { db } from "@/lib/db"
import { createProductLocal } from "@/lib/products"
import type { Category } from "@/lib/types"

// The space matters: "1 HP" sorts before "1.5 HP", so the sizes appear in the right order
const PRESETS = ["1 HP", "1.5 HP", "2 HP", "2.5 HP", "3 HP"]

interface Row {
  label: string
  price: string
  cost: string
  qty: string
}

const blankRow = (label: string): Row => ({ label, price: "", cost: "", qty: "" })
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

export default function AddWithOptionsDialog({
  open,
  onOpenChange,
  categories,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
}) {
  const [name, setName] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [tracks, setTracks] = useState(false)
  const [warranty, setWarranty] = useState("")
  const [rows, setRows] = useState<Row[]>([])
  const [custom, setCustom] = useState("")
  const [busy, setBusy] = useState(false)

  const has = (label: string) => rows.some((r) => same(r.label, label))

  function toggle(label: string) {
    setRows((prev) =>
      prev.some((r) => same(r.label, label))
        ? prev.filter((r) => !same(r.label, label))
        : [...prev, blankRow(label)],
    )
  }

  function addCustom() {
    const label = custom.trim()
    if (!label) return
    if (has(label)) {
      toast.error("That option is already in the list")
      return
    }
    setRows((prev) => [...prev, blankRow(label)])
    setCustom("")
  }

  function setField(label: string, field: "price" | "cost" | "qty", value: string) {
    setRows((prev) => prev.map((r) => (same(r.label, label) ? { ...r, [field]: value } : r)))
  }

  function reset() {
    setName("")
    setCategoryId("")
    setTracks(false)
    setWarranty("")
    setRows([])
    setCustom("")
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const base = name.trim()
    if (!base) {
      toast.error("Enter the product name")
      return
    }
    if (rows.length === 0) {
      toast.error("Choose at least one option")
      return
    }
    const months = warranty.trim() === "" ? null : Number(warranty)
    if (months !== null && (!Number.isInteger(months) || months < 0 || months > 120)) {
      toast.error("Warranty must be a whole number of months, 0 to 120")
      return
    }

    // Check every row before anything is created
    const items: { name: string; price: number; cost: number; qty: number }[] = []
    for (const r of rows) {
      const price = parseFloat(r.price)
      if (Number.isNaN(price) || price < 0) {
        toast.error(`Enter a price for ${r.label}`)
        return
      }
      const cost = r.cost.trim() === "" ? 0 : parseFloat(r.cost)
      if (Number.isNaN(cost) || cost < 0) {
        toast.error(`Enter a valid cost for ${r.label}`)
        return
      }
      const qty = tracks || r.qty.trim() === "" ? 0 : Number(r.qty)
      if (!Number.isInteger(qty) || qty < 0) {
        toast.error(`Quantity for ${r.label} must be a whole number`)
        return
      }
      items.push({ name: `${base} ${r.label}`, price, cost, qty })
    }

    const existing = new Set((await db.products.toArray()).map((p) => p.name.toLowerCase()))
    const clash = items.filter((i) => existing.has(i.name.toLowerCase()))
    if (clash.length > 0) {
      toast.error(`Already exists: ${clash.map((c) => c.name).join(", ")}`)
      return
    }

    setBusy(true)
    try {
      for (const i of items) {
        await createProductLocal({
          name: i.name,
          price_pesewas: Math.round(i.price * 100),
          cost_pesewas: Math.round(i.cost * 100),
          sku: null,
          barcode: null,
          category_id: categoryId || null,
          tracks_serials: tracks,
          warranty_months: months,
          opening_qty: i.qty,
        })
      }
      toast.success(`${items.length} products added`)
      reset()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the products")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add product with options</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="o-name">Product name</Label>
            <Input
              id="o-name"
              placeholder="Midea Split AC"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Each option is added to this name, for example "Midea Split AC 1.5 HP".
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="o-category">Category</Label>
            <select
              id="o-category"
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={tracks} onChange={(e) => setTracks(e.target.checked)} />
            Track serial numbers (each unit)
          </label>
          <div className="space-y-1.5">
            <Label htmlFor="o-warranty">Warranty in months (optional)</Label>
            <Input
              id="o-warranty"
              inputMode="numeric"
              placeholder="12"
              value={warranty}
              onChange={(e) => setWarranty(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>Options</Label>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <Button
                  key={p}
                  type="button"
                  size="sm"
                  variant={has(p) ? "default" : "outline"}
                  onClick={() => toggle(p)}
                >
                  {p}
                </Button>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Other, e.g. 12000 BTU"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    addCustom()
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={addCustom}>
                Add
              </Button>
            </div>
          </div>

          {rows.map((r) => (
            <div key={r.label} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">
                  {name.trim() ? `${name.trim()} ` : ""}
                  {r.label}
                </p>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline"
                  onClick={() => toggle(r.label)}
                >
                  Remove
                </button>
              </div>
              <div className={tracks ? "grid grid-cols-2 gap-2" : "grid grid-cols-3 gap-2"}>
                <div className="space-y-1">
                  <Label className="text-xs">Price (GH₵)</Label>
                  <Input
                    inputMode="decimal"
                    value={r.price}
                    onChange={(e) => setField(r.label, "price", e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cost (GH₵)</Label>
                  <Input
                    inputMode="decimal"
                    value={r.cost}
                    onChange={(e) => setField(r.label, "cost", e.target.value)}
                  />
                </div>
                {!tracks && (
                  <div className="space-y-1">
                    <Label className="text-xs">In stock</Label>
                    <Input
                      inputMode="numeric"
                      placeholder="0"
                      value={r.qty}
                      onChange={(e) => setField(r.label, "qty", e.target.value)}
                    />
                  </div>
                )}
              </div>
            </div>
          ))}

          {tracks && rows.length > 0 && (
            <p className="text-xs text-muted-foreground">
              After saving, tap the stock figure on each product to add its serial numbers.
            </p>
          )}

          <Button type="submit" className="w-full" disabled={busy || rows.length === 0}>
            {busy ? "Saving..." : `Create ${rows.length || ""} product${rows.length === 1 ? "" : "s"}`}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
