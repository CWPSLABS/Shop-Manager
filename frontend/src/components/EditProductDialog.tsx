import { useState } from "react"
import type { FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { deleteProductLocal, updateProductLocal } from "@/lib/productEdit"
import type { Category, Product } from "@/lib/types"

const toMoney = (pesewas: number) => (pesewas / 100).toFixed(2)

// Mount it with key={product.id} so the form starts from that product's values
export default function EditProductDialog({
  product,
  categories,
  onClose,
}: {
  product: Product | null
  categories: Category[]
  onClose: () => void
}) {
  const [f, setF] = useState(() => ({
    name: product?.name ?? "",
    category_id: product?.category_id ?? "",
    price: product ? toMoney(product.price_pesewas) : "",
    cost: product ? toMoney(product.cost_pesewas) : "",
    sku: product?.sku ?? "",
    barcode: product?.barcode ?? "",
    warranty: product?.warranty_months != null ? String(product.warranty_months) : "",
  }))
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!product) return
    const name = f.name.trim()
    const price = parseFloat(f.price)
    const cost = f.cost.trim() === "" ? 0 : parseFloat(f.cost)
    if (!name || Number.isNaN(price) || price < 0) {
      toast.error("Enter a name and a valid price")
      return
    }
    if (Number.isNaN(cost) || cost < 0) {
      toast.error("Enter a valid cost price")
      return
    }
    const warranty = f.warranty.trim() === "" ? null : Number(f.warranty)
    if (warranty !== null && (!Number.isInteger(warranty) || warranty < 0 || warranty > 120)) {
      toast.error("Warranty must be a whole number of months, 0 to 120")
      return
    }
    setBusy(true)
    try {
      const changed = await updateProductLocal(product.id, {
        name,
        category_id: f.category_id || null,
        price_pesewas: Math.round(price * 100),
        cost_pesewas: Math.round(cost * 100),
        sku: f.sku.trim() || null,
        barcode: f.barcode.trim() || null,
        warranty_months: warranty,
      })
      toast.success(changed ? "Product updated" : "No changes to save")
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the changes")
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!product) return
    const extra = product.tracks_serials ? " Units still in stock will stay on record." : ""
    if (!confirm(`Delete "${product.name}"? It will no longer appear for selling. Past sales keep their details.${extra}`)) {
      return
    }
    await deleteProductLocal(product.id)
    toast.success("Product deleted")
    onClose()
  }

  return (
    <Dialog open={product !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit product</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="e-name">Name</Label>
            <Input id="e-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-category">Category</Label>
            <select
              id="e-category"
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              value={f.category_id}
              onChange={(e) => setF({ ...f, category_id: e.target.value })}
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="e-price">Price (GH₵)</Label>
              <Input
                id="e-price"
                inputMode="decimal"
                value={f.price}
                onChange={(e) => setF({ ...f, price: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-cost">Cost (GH₵)</Label>
              <Input
                id="e-cost"
                inputMode="decimal"
                value={f.cost}
                onChange={(e) => setF({ ...f, cost: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-sku">SKU</Label>
            <Input id="e-sku" value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-barcode">Barcode</Label>
            <Input
              id="e-barcode"
              inputMode="numeric"
              value={f.barcode}
              onChange={(e) => setF({ ...f, barcode: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="e-warranty">Warranty in months</Label>
            <Input
              id="e-warranty"
              inputMode="numeric"
              value={f.warranty}
              onChange={(e) => setF({ ...f, warranty: e.target.value })}
            />
          </div>
          {product?.tracks_serials && (
            <p className="text-xs text-muted-foreground">
              This product tracks serial numbers. That setting can't be changed after the product is created.
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </Button>
          <Button type="button" variant="outline" className="w-full text-destructive" onClick={remove}>
            Delete product
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}