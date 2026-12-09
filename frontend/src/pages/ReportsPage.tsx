import { useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { Button } from "@/components/ui/button"
import { useBalances } from "@/lib/customers"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { RANGES, downloadSalesCsv, loadReport } from "@/lib/reports"
import type { RangeKey } from "@/lib/reports"
import { cn } from "@/lib/utils"

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between p-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  )
}

export default function ReportsPage() {
  const [range, setRange] = useState<RangeKey>("today")
  const [by, setBy] = useState<"revenue" | "units">("revenue")
  const role = useLiveQuery(() => db.meta.get("role"), [])
  const report = useLiveQuery(() => loadReport(range), [range])
  const balances = useBalances()

  if (role?.value === "cashier") {
    return <p className="p-4 text-sm text-muted-foreground">Reports are available to only owners and managers.</p>
  }

  const owed = [...(balances?.values() ?? [])].filter((b) => b > 0).reduce((a, b) => a + b, 0)
  const top = [...(report?.top ?? [])]
    .sort((a, b) => (by === "revenue" ? b.revenue - a.revenue : b.qty - a.qty))
    .slice(0, 10)
  const peak = Math.max(1, ...(report?.days.map((d) => d.total) ?? []))

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <h1 className="text-lg font-semibold">Reports</h1>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {RANGES.map((r) => (
            <Button
              key={r.key}
              size="sm"
              variant={range === r.key ? "default" : "outline"}
              onClick={() => setRange(r.key)}
            >
              {r.label}
            </Button>
          ))}
        </div>
      </header>

      {report === undefined ? (
        <p className="p-4 text-sm text-muted-foreground">Loading...</p>
      ) : (
        <div className="space-y-6 p-4">
          <section className="grid grid-cols-2 gap-2">
            
            <Stat
              label="Net sales"
              value={formatMoney(report.netRevenue)}
              sub={
                report.refunds.count > 0
                  ? `${report.count} sales · ${report.refunds.count} returns (−${formatMoney(report.refunds.total)})`
                  : `${report.count} sales`
              }
            />
            
            <Stat label="Average sale" value={formatMoney(report.average)} sub={`${report.items} items sold`} />
            <div className="col-span-2 rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Gross profit</p>
              {report.coveredRevenue !== 0 || report.profit !== 0 ? (
                <>
                  <p className="text-lg font-semibold">
                    {formatMoney(report.profit)}
                    {report.coveredRevenue > 0 && (
                      <span className="text-sm font-normal text-muted-foreground">
                        {" "}
                        ({Math.round((report.profit / report.coveredRevenue) * 100)}% margin)
                      </span>
                    )}
                  </p>
                  {report.uncoveredItems > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {report.uncoveredItems} items sold have no cost price and aren't included.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                 Include cost prices to your products, to see profit.
                </p>
              )}
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Money collected</h2>
            <div className="divide-y rounded-lg border"> 
              <Row label="Cash" value={formatMoney(report.cashIn)} />
              <Row label="MoMo" value={formatMoney(report.momoIn)} />
              <Row label="Total collected (after refunds)" value={formatMoney(report.cashIn + report.momoIn)} />
              <Row label="Sold on credit" value={formatMoney(report.creditGiven)} />
              {report.refunds.cash + report.refunds.momo > 0 && (
                <Row
                  label="Refunded (cash / MoMo)"
                  value={`−${formatMoney(report.refunds.cash + report.refunds.momo)}`}
                />
              )}
              {report.refunds.debt > 0 && (
                <Row label="Taken off customer debts" value={formatMoney(report.refunds.debt)} />
              )} 
            </div>
            {report.debtPayments > 0 && (
              <p className="text-xs text-muted-foreground">
                Includes {formatMoney(report.debtPayments)} paid by customers towards their debts.
              </p>
            )}
            <p className="text-xs text-muted-foreground">Customers currently owe you {formatMoney(owed)} in total.</p>
          </section>

          {report.days.length > 1 && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Sales by day</h2>
              <div className="flex h-32 items-end gap-1 rounded-lg border p-3">
                {report.days.map((d, i) => (
                  <div
                    key={d.key}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                    title={`${d.label}: ${formatMoney(d.total)} (${d.count} sales)`}
                  >
                    <div
                      className={cn("w-full rounded-t bg-primary", d.total === 0 && "bg-muted")}
                      style={{ height: `${Math.max(3, (d.total / peak) * 100)}%` }}
                    />
                    <span className="h-3 text-[9px] leading-3 text-muted-foreground">
                      {report.days.length <= 10 || i % 5 === 0 ? d.label.split(" ")[0] : ""}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Top sellers</h2>
              <div className="flex gap-1">
                <Button size="sm" variant={by === "revenue" ? "default" : "outline"} onClick={() => setBy("revenue")}>
                  By value
                </Button>
                <Button size="sm" variant={by === "units" ? "default" : "outline"} onClick={() => setBy("units")}>
                  By units
                </Button>
              </div>
            </div>
            {top.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sales in this period.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {top.map((t) => (
                  <li key={t.key} className="flex items-center justify-between gap-2 p-3 text-sm">
                    <span className="min-w-0 truncate">{t.name}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {t.qty} sold · {formatMoney(t.revenue)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Stock</h2>
            <div className="divide-y rounded-lg border">
              <Row label="Value at cost" value={formatMoney(report.stock.costValue)} />
              <Row label="Value at selling price" value={formatMoney(report.stock.retailValue)} />
              <Row label="Out of stock" value={`${report.stock.outOfStock.length} products`} />
            </div>
            {report.stock.outOfStock.length > 0 && (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {report.stock.outOfStock.slice(0, 10).map((p) => (
                  <li key={p.id} className="flex justify-between">
                    <span className="truncate">{p.name}</span>
                    <span className={p.qty < 0 ? "text-destructive" : ""}>{p.qty}</span>
                  </li>
                ))}
                {report.stock.outOfStock.length > 10 && <li>...and {report.stock.outOfStock.length - 10} more</li>}
              </ul>
            )}
          </section>

          <Button
            variant="outline"
            className="w-full"
            disabled={report.sales.length === 0 && report.returns.length === 0}
            onClick={() => downloadSalesCsv(report)}
          >
            Download these sales (CSV)
          </Button>
        </div>
      )}
    </div>
  )
}