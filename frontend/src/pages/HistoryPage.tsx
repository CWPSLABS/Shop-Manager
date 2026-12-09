import { useMemo, useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import ReturnDialog from "@/components/ReturnsDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { METHOD_LABEL, formatWhen, printReceipt, warrantyDate } from "@/lib/receipt"
import type { Sale } from "@/lib/types"
import { useShowMore } from "@/lib/useShowMore"

export default function HistoryPage() {
  const [search, setSearch] = useState("")
  const [returning, setReturning] = useState<Sale | null>(null)
  const role = useLiveQuery(() => db.meta.get("role"), [])
  const canReturn = role?.value !== "cashier" // the server enforces this too

  const sales = useLiveQuery(async () => {
    const s = search.trim().toLowerCase()
    const all = db.sales.orderBy("sold_at").reverse()
    if (!s) return all.limit(100).toArray()
    return (await all.toArray()).filter(
      (sale) =>
        sale.receipt_no.toLowerCase().includes(s) ||
        sale.customer_name?.toLowerCase().includes(s) ||
        sale.items.some(
          (i) =>
            i.name.toLowerCase().includes(s) || (i.serials ?? []).some((x) => x.toLowerCase().includes(s)),
        ),
    )
  }, [search])

  const unsynced = useLiveQuery(
    async () =>
      new Set((await db.outbox.toArray()).filter((o) => o.path === "/sales").map((o) => o.entityId)),
    [],
  )

  const returns = useLiveQuery(() => db.returns.toArray(), [])
  const returnedBySale = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of returns ?? []) {
      m.set(r.sale_id, (m.get(r.sale_id) ?? 0) + r.items.reduce((a, i) => a + i.quantity, 0))
    }
    return m
  }, [returns])

  const { visible, remaining, showMore } = useShowMore(sales ?? [], search)

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <h1 className="text-lg font-semibold">Sales History</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {search.trim() ? "Search results" : "Latest 100 sales"}
        </p>
      </header>

      <div className="space-y-3 p-4">
        <Input
          placeholder="Search receipt, customer, product or IMEI"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {sales === undefined && <p className="text-sm text-muted-foreground">Loading...</p>}
        {sales && sales.length === 0 && <p className="text-sm text-muted-foreground">No sales found.</p>}

        <ul className="divide-y rounded-lg border">
          {visible.map((s) => {
            const sold = s.items.reduce((a, i) => a + i.quantity, 0)
            const back = returnedBySale.get(s.id) ?? 0
            const fully = sold > 0 && back >= sold
            return (
              <li key={s.id} className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {s.receipt_no} · {formatMoney(s.total_pesewas)}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatWhen(s.sold_at)} · {METHOD_LABEL[s.payment_method]}
                    {s.customer_name ? ` · ${s.customer_name}` : ""}
                  </p>
                  {s.items
                    .filter((i) => i.serials?.length)
                    .map((i, idx) => {
                      const end = i.warranty_months ? warrantyDate(s.sold_at, i.warranty_months) : null
                      return (
                        <p key={idx} className="text-xs text-muted-foreground">
                          {i.name} · S/N {i.serials!.join(", ")}
                          {end &&
                            ` · warranty ${end < new Date() ? "ended" : "until"} ${end.toLocaleDateString("en-GB")}`}
                        </p>
                      )
                    })}
                  {back > 0 && (
                    <p className="text-xs text-destructive">
                      {fully ? "Fully returned" : `Part returned (${back} of ${sold} items)`}
                    </p>
                  )}
                  {s.sync_error && <p className="text-xs text-destructive">Could not sync: {s.sync_error}</p>}
                  {!s.sync_error && unsynced?.has(s.id) && (
                    <p className="text-xs text-muted-foreground">Not synced yet</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button size="sm" variant="outline" onClick={() => printReceipt(s)}>
                    Print Receipt
                  </Button>
                  {canReturn && !s.sync_error && !fully && (
                    <Button size="sm" variant="outline" onClick={() => setReturning(s)}>
                      Return Product
                    </Button>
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

      <ReturnDialog key={returning?.id ?? "none"} sale={returning} onClose={() => setReturning(null)} />
    </div>
  )
}