import { useMemo, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { printReceipt, whatsappLink } from "@/lib/receipt"
import { createSaleLocal } from "@/lib/sales"
import type { CartLine } from "@/lib/sales"
import type { PaymentMethod, Product, Sale } from "@/lib/types"
import { useOnline } from "@/lib/useOnline"
import { cn } from "@/lib/utils"
import { useShowMore } from "@/lib/useShowMore"
import CustomerPicker from "@/components/CustomerPicker"
import { createCustomerLocal } from "@/lib/customers"
import type { CustomerChoice } from "@/lib/customers"

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "momo", label: "MoMo" },
  { value: "credit", label: "Credit" },
]

const lineKey = (l: CartLine) => l.serial ?? l.product_id

export default function SalesPage() {
  const [search, setSearch] = useState("")
  const [activeCat, setActiveCat] = useState<string | null>(null)
  const [cart, setCart] = useState<CartLine[]>([])
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [customer, setCustomer] = useState<CustomerChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [lastSale, setLastSale] = useState<Sale | null>(null)
  const [pickFor, setPickFor] = useState<Product | null>(null)
  const [unitSearch, setUnitSearch] = useState("")
  const online = useOnline()

  const products = useLiveQuery(() => db.products.orderBy("name").toArray(), [])
  const categories = useLiveQuery(() => db.categories.orderBy("name").toArray(), []) ?? []
  const units = useLiveQuery(() => db.units.where("status").equals("in_stock").toArray(), [])
  const stock = useLiveQuery(() => db.stock.toArray(), [])
  const pending = useLiveQuery(() => db.outbox.count(), [], 0)
  const serverOk = useLiveQuery(() => db.meta.get("server_ok"), [])
  const shop = useLiveQuery(() => db.meta.get("shop_name"), [])
  const reachable = online && serverOk?.value !== "0"

  const stockMap = useMemo(() => new Map((stock ?? []).map((s) => [s.product_id, s.qty])), [stock])

  const startOfDay = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d.toISOString()
  }, [])
  const today = useLiveQuery(async () => {
    const rows = await db.sales.where("sold_at").aboveOrEqual(startOfDay).toArray()
    return { count: rows.length, total: rows.reduce((s, r) => s + r.total_pesewas, 0) }
  }, [startOfDay])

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
  const available = useMemo(() => {
    if (!pickFor) return []
    const inCart = new Set(cart.map((l) => l.serial))
    const s = unitSearch.trim().toUpperCase()
    return (units ?? [])
      .filter(
        (u) =>
          u.product_id === pickFor.id && !inCart.has(u.serial_number) && (!s || u.serial_number.includes(s)),
      )
      .slice(0, 50)
  }, [units, pickFor, cart, unitSearch])

  const total = cart.reduce((s, l) => s + l.unit_price_pesewas * l.quantity, 0)
  const count = cart.reduce((s, l) => s + l.quantity, 0)

  function addToCart(p: Product) {
    if (p.tracks_serials) {
      setPickFor(p) // serial-tracked items are sold one chosen unit at a time
      return
    }
    setCart((prev) =>
      prev.some((l) => !l.serial && l.product_id === p.id)
        ? prev.map((l) => (!l.serial && l.product_id === p.id ? { ...l, quantity: l.quantity + 1 } : l))
        : [
            ...prev,
          { product_id: p.id, name: p.name, unit_price_pesewas: p.price_pesewas, cost_pesewas: p.cost_pesewas, quantity: 1 },
          ],
    )
  }

  function addUnit(p: Product, serial: string) {
    setCart((prev) => [
      ...prev,
      {
        product_id: p.id,
        name: p.name,
        unit_price_pesewas: p.price_pesewas,
        cost_pesewas: p.cost_pesewas,
        quantity: 1,
        serial,
        warranty_months: p.warranty_months,
        
      },
    ])
  }

  function changeQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => (lineKey(l) === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
    )
  }

  function closePicker() {
    setPickFor(null)
    setUnitSearch("")
  }

    async function confirmSale() {
    setBusy(true)
    try {
      let who: { id: string; name: string } | null = null
      if (method === "credit") {
        if (!customer) throw new Error("Choose or add the customer for a credit sale")
        if (customer.id === null) {
          who = await createCustomerLocal(customer.name, customer.phone)
          setCustomer({ id: who.id, name: who.name }) // so a retry doesn't create them twice
        } else {
          who = { id: customer.id, name: customer.name }
        }
      } // <-- this closing brace was missing

      const sale = await createSaleLocal(cart, method, who)
      toast.success(`Sale ${sale.receipt_no} · ${formatMoney(sale.total_pesewas)}`)
      setCart([])
      setCustomer(null)
      setMethod("cash")
      setCheckoutOpen(false)
      setLastSale(sale)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the sale")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl pb-36">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <h1 className="text-lg font-semibold">Sales Today</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {reachable ? "Online" : "Offline"}
          {pending > 0 && ` · ${pending} waiting to sync`}
          {today && ` · Today: ${formatMoney(today.total)} (${today.count} sales)`}
        </p>
      </header>

      <div className="space-y-3 p-4">
        <Input
          placeholder="Search name, SKU or barcode"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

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

        {products === undefined && <p className="text-sm text-muted-foreground">Loading...</p>}
        {products && filtered.length === 0 && (
          <p className="text-sm text-muted-foreground">No sales found, make your first sale.</p>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {visible.map((p) => {
            const qty = stockMap.get(p.id) ?? 0
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => addToCart(p)}
                className="flex min-h-24 flex-col justify-between rounded-lg border p-3 text-left active:bg-muted"
              >
                <span className="text-sm font-medium leading-tight">{p.name}</span>
                <span>
                  <span className="block font-semibold">{formatMoney(p.price_pesewas)}</span>
                  <span className={cn("text-xs", qty <= 0 ? "text-destructive" : "text-muted-foreground")}>
                    {qty} in stock{p.tracks_serials ? " · S/N" : ""}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
              {remaining > 0 && (
          <Button variant="outline" className="w-full" onClick={showMore}>
            Show more ({remaining})
          </Button>
        )}
      </div>

      {cart.length > 0 && (
          <div className="fixed inset-x-0 bottom-[calc(3.5rem_+_env(safe-area-inset-bottom))] z-10 border-t bg-background p-3">
          <div className="mx-auto max-w-2xl">
            <Button className="w-full" size="lg" onClick={() => setCheckoutOpen(true)}>
              View cart ({count}) · {formatMoney(total)}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={pickFor !== null} onOpenChange={(o) => !o && closePicker()}>
        <DialogContent className="max-h-[90svh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{pickFor?.name}</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Search serial / IMEI"
            value={unitSearch}
            onChange={(e) => setUnitSearch(e.target.value)}
          />
          {available.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No units available. Add units with serial numbers from the Products tab.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {available.map((u) => (
                <li key={u.serial_number}>
                  <button
                    type="button"
                    className="w-full p-3 text-left font-mono text-sm active:bg-muted"
                    onClick={() => pickFor && addUnit(pickFor, u.serial_number)}
                  >
                    {u.serial_number}
                  </button>
                </li>
              ))}
            </ul>
          
          )}
          <Button className="w-full" onClick={closePicker}>
            Done
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={checkoutOpen} onOpenChange={setCheckoutOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Checkout</DialogTitle>
          </DialogHeader>

          <ul className="divide-y rounded-lg border">
            {cart.map((l) => (
              <li key={lineKey(l)} className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{l.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {l.serial ? `S/N ${l.serial} · ` : ""}
                    {formatMoney(l.unit_price_pesewas)}
                    {l.serial ? "" : " each"}
                  </p>
                </div>
                {l.serial ? (
                  <Button size="sm" variant="outline" onClick={() => changeQty(lineKey(l), -1)}>
                    Remove
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => changeQty(lineKey(l), -1)}>
                      −
                    </Button>
                    <span className="w-6 text-center text-sm">{l.quantity}</span>
                    <Button size="sm" variant="outline" onClick={() => changeQty(lineKey(l), 1)}>
                      +
                    </Button>
                  </div>
                
                )}
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between text-lg font-semibold">
            <span>Total</span>
            <span>{formatMoney(total)}</span>
          </div>

          <div className="space-y-1.5">
            <Label>Payment</Label>
            <div className="grid grid-cols-3 gap-2">
              {METHODS.map((m) => (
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
          </div>

        {method === "credit" && <CustomerPicker value={customer} onChange={setCustomer} />} 
            
          <Button className="w-full" size="lg" disabled={busy || cart.length === 0} onClick={confirmSale}>
            {busy ? "Saving..." : `Confirm sale · ${formatMoney(total)}`}
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setCart([])}>
            Clear cart
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={lastSale !== null} onOpenChange={(o) => !o && setLastSale(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sale complete</DialogTitle>
          </DialogHeader>
          {lastSale && (
            <p className="text-sm text-muted-foreground">
              {lastSale.receipt_no} · {formatMoney(lastSale.total_pesewas)}
            </p>
          )}
          <Button className="w-full" size="lg" onClick={() => lastSale && printReceipt(lastSale)}>
            Print receipt
          </Button>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => lastSale && window.open(whatsappLink(lastSale, shop?.value ?? ""), "_blank")}
          >
            Send via WhatsApp
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setLastSale(null)}>
            New sale
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}

