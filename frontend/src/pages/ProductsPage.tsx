import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import EditProductDialog from "@/components/EditProductDialog"
import StockDialog from "@/components/StockDialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { tokens } from "@/lib/api"
import { createCategoryLocal } from "@/lib/categories"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { createProductLocal } from "@/lib/products"
import type { Category, Product } from "@/lib/types"
import { useOnline } from "@/lib/useOnline"
import { useShowMore } from "@/lib/useShowMore"
import { cn } from "@/lib/utils"

const emptyForm = {
  name: "",
  price: "",
  sku: "",
  barcode: "",
  category_id: "",
  qty: "",
  tracks_serials: false,
  warranty: "",
  cost: "",
}

function AddCategoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await createCategoryLocal(name)
      toast.success("Category added")
      setName("")
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save category")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New category</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="c-name">Name</Label>
            <Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving..." : "Save category"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AddProductDialog({
  open,
  onOpenChange,
  categories,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
}) {
  const [f, setF] = useState(emptyForm)
  const [busy, setBusy] = useState(false)
  const online = useOnline()

  async function submit(e: FormEvent) {
    e.preventDefault()
    const price = parseFloat(f.price)
    if (!f.name.trim() || Number.isNaN(price) || price < 0) {
      toast.error("Enter a name and a valid price")
      return
    }
      const cost = f.cost.trim() === "" ? 0 : parseFloat(f.cost)
    if (Number.isNaN(cost) || cost < 0) {
      toast.error("Enter a valid cost price")
      return
    }  
    
    const qty = f.tracks_serials || f.qty.trim() === "" ? 0 : Number(f.qty)
    if (!Number.isInteger(qty) || qty < 0) {
      toast.error("Opening quantity must be a whole number")
      return
    }
    const warranty = f.warranty.trim() === "" ? null : Number(f.warranty)
    if (warranty !== null && (!Number.isInteger(warranty) || warranty < 0 || warranty > 120)) {
      toast.error("Warranty must be a whole number of months, 0 to 120")
      return
    }
    setBusy(true)
    try {
      await createProductLocal({
        name: f.name.trim(),
        price_pesewas: Math.round(price * 100),
        sku: f.sku.trim() || null,
        barcode: f.barcode.trim() || null,
        category_id: f.category_id || null,
        tracks_serials: f.tracks_serials,
        warranty_months: warranty,
        opening_qty: qty,
        cost_pesewas: Math.round(cost * 100)
      })
      toast.success(online ? "Product added" : "Saved on this device. It will sync when you're online.")
      setF(emptyForm)
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save product")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add product</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="p-name">Name</Label>
            <Input id="p-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-category">Category</Label>
            <select
              id="p-category"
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
          <div className="space-y-1.5">
            <Label htmlFor="p-price">Price (GH₵)</Label>
            <Input
              id="p-price"
              inputMode="decimal"
              placeholder="12.50"
              value={f.price}
              onChange={(e) => setF({ ...f, price: e.target.value })}
            />
          </div>
          
          <div className="space-y-1.5">
            <Label htmlFor="p-cost">Cost price (GH₵, optional)</Label>
            <Input
              id="p-cost"
              inputMode="decimal"
              placeholder="What you paid for it"
              value={f.cost}
              onChange={(e) => setF({ ...f, cost: e.target.value })}
            />
          </div>
          
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={f.tracks_serials}
              onChange={(e) => setF({ ...f, tracks_serials: e.target.checked })}
            />
            Track serial numbers / IMEI
          </label>
          {f.tracks_serials ? (
            <p className="text-xs text-muted-foreground">
              After saving, tap the stock figure on the product to add units with their serial numbers.
            </p>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="p-qty">Opening quantity (optional)</Label>
              <Input
                id="p-qty"
                inputMode="numeric"
                placeholder="0"
                value={f.qty}
                onChange={(e) => setF({ ...f, qty: e.target.value })}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="p-warranty">Warranty in months (optional)</Label>
            <Input
              id="p-warranty"
              inputMode="numeric"
              placeholder="12"
              value={f.warranty}
              onChange={(e) => setF({ ...f, warranty: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-sku">SKU (optional)</Label>
            <Input id="p-sku" value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-barcode">Barcode (optional)</Label>
            <Input
              id="p-barcode"
              inputMode="numeric"
              value={f.barcode}
              onChange={(e) => setF({ ...f, barcode: e.target.value })}
            />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving..." : "Save product"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function ProductsPage() {
  const [search, setSearch] = useState("")
  const [activeCat, setActiveCat] = useState<string | null>(null)
  const [productOpen, setProductOpen] = useState(false)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [stockFor, setStockFor] = useState<Product | null>(null)
  const [editing, setEditing] = useState<Product | null>(null)
  const navigate = useNavigate()
  const online = useOnline()

  const products = useLiveQuery(() => db.products.orderBy("name").toArray(), [])
  const categories = useLiveQuery(() => db.categories.orderBy("name").toArray(), []) ?? []
  const stock = useLiveQuery(() => db.stock.toArray(), [])
  const pending = useLiveQuery(() => db.outbox.count(), [], 0)
  const serverOk = useLiveQuery(() => db.meta.get("server_ok"), [])
  const lastSynced = useLiveQuery(() => db.meta.get("last_synced"), [])
  const role = useLiveQuery(() => db.meta.get("role"), [])
  const reachable = online && serverOk?.value !== "0"
  const canManage = role?.value !== "cashier" // the server enforces this too; this just hides the buttons

  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories])
  const stockMap = useMemo(() => new Map((stock ?? []).map((s) => [s.product_id, s.qty])), [stock])

  const filtered = useMemo(() => {
    let list = products ?? []
    if (activeCat) list = list.filter((p) => p.category_id === activeCat)
    const s = search.trim().toLowerCase()
    if (!s) return list
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(s) ||
        p.sku?.toLowerCase().includes(s) ||
        p.barcode?.includes(s),
    )
  }, [products, search, activeCat])

  const { visible, remaining, showMore } = useShowMore(filtered, `${search}|${activeCat}`)

  function logout() {
    if (pending > 0 && !confirm("You have changes that haven't synced yet. Log out anyway?")) return
    tokens.clear()
    navigate("/login", { replace: true })
  }

  return (
    <div className="mx-auto max-w-2xl pb-20">
           <header className="sticky top-0 z-10 border-b bg-background p-4">
        <h1 className="text-lg font-semibold">Products</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {reachable ? "Online" : "Offline"}
          {pending > 0 && ` · ${pending} waiting to sync`}
          {lastSynced && ` · Synced ${new Date(lastSynced.value).toLocaleTimeString()}`}
        </p>
        {canManage && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setProductOpen(true)}>
              Add Product
            </Button>
            <Button size="sm" variant="outline" onClick={() => setCategoryOpen(true)}>
              Create Category
            </Button>
          </div>
        )}
      </header>
      
      <div className="space-y-3 p-4">
        <Input
          placeholder="Search name, SKU or barcode"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {canManage && (
          <Link to="/products/import" className="block text-xs text-muted-foreground underline">
            Import products from a spreadsheet
          </Link>
        )}

        {categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Button
              size="sm"
              variant={activeCat === null ? "default" : "outline"}
              onClick={() => setActiveCat(null)}
            >
              All
            </Button>
            {categories.map((c) => (
              <Button
                key={c.id}
                size="sm"
                variant={activeCat === c.id ? "default" : "outline"}
                onClick={() => setActiveCat(c.id)}
              >
                {c.name}
              </Button>
            ))}
          </div>
        )}

       {products && products.length === 0 && (
          <div className="space-y-1 rounded-lg border p-4 text-sm">
            <p className="font-medium">No products yet</p>
            <p className="text-muted-foreground">Add your products first, then they appear here.</p>
            <Link to="/products" className="inline-block underline">
              Go to Products
            </Link>
          </div>
        )}
        {products && products.length > 0 && filtered.length === 0 && (
          <p className="text-sm text-muted-foreground">No products found.</p>
        )}
        
        <ul className="divide-y rounded-lg border">
          {visible.map((p) => {
            const qty = stockMap.get(p.id) ?? 0
            const stockStyle = qty <= 0 ? "text-destructive" : "text-muted-foreground"
            return (
              <li key={p.id} className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="font-medium">{p.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[
                      p.category_id ? categoryName.get(p.category_id) : null,
                      p.sku,
                      p.barcode,
                      p.tracks_serials ? "S/N tracked" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || p.unit}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <p className="font-semibold">{formatMoney(p.price_pesewas)}</p>
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => setStockFor(p)}
                      className={cn("text-xs underline", stockStyle)}
                    >
                      Stock: {qty}
                    </button>
                  ) : (
                    <span className={cn("text-xs", stockStyle)}>Stock: {qty}</span>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      className="text-xs text-muted-foreground underline"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {remaining > 0 && (
          <Button variant="outline" className="w-full" onClick={showMore}>
            Show more ({remaining})
          </Button>
        )}
      </div>

      <AddProductDialog open={productOpen} onOpenChange={setProductOpen} categories={categories} />
      <AddCategoryDialog open={categoryOpen} onOpenChange={setCategoryOpen} />
      <StockDialog
        key={stockFor?.id ?? "none"}
        product={stockFor}
        current={stockFor ? (stockMap.get(stockFor.id) ?? 0) : 0}
        onClose={() => setStockFor(null)}
      />
      <EditProductDialog
        key={editing?.id ?? "none"}
        product={editing}
        categories={categories}
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
