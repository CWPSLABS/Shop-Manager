import Papa from "papaparse"
import { db } from "./db"
import type { RefundMethod, Sale, SaleReturn } from "./types"

export type RangeKey = "today" | "yesterday" | "7d" | "30d" | "month"

export const RANGES: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "month", label: "This month" },
]

const startOfDay = (d: Date) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

const addDays = (d: Date, n: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

// "to" is exclusive: the start of the day after the last day included
export function rangeFor(key: RangeKey): { from: Date; to: Date } {
  const today = startOfDay(new Date())
  switch (key) {
    case "today":
      return { from: today, to: addDays(today, 1) }
    case "yesterday":
      return { from: addDays(today, -1), to: today }
    case "7d":
      return { from: addDays(today, -6), to: addDays(today, 1) }
    case "30d":
      return { from: addDays(today, -29), to: addDays(today, 1) }
    case "month":
      return {
        from: new Date(today.getFullYear(), today.getMonth(), 1),
        to: new Date(today.getFullYear(), today.getMonth() + 1, 1),
      }
  }
}

export interface TopItem {
  key: string
  name: string
  qty: number
  revenue: number
}

export type ReportReturn = SaleReturn & { receipt: string }

export interface Report {
  from: Date
  to: Date
  sales: Sale[]
  returns: ReportReturn[]
  revenue: number // gross sales
  refunds: Record<"count" | "total" | RefundMethod, number>
  netRevenue: number // sales minus refunds
  count: number
  items: number
  average: number
  profit: number
  coveredRevenue: number // revenue from lines whose cost is known
  uncoveredItems: number // items sold with no cost price, left out of profit
  creditGiven: number
  cashIn: number // cash sales + cash debt payments - cash refunds
  momoIn: number // MoMo sales + MoMo debt payments - MoMo refunds
  debtPayments: number
  days: { key: string; label: string; total: number; count: number }[]
  top: TopItem[]
  stock: {
    costValue: number
    retailValue: number
    outOfStock: { id: string; name: string; qty: number }[]
  }
}

export async function loadReport(key: RangeKey): Promise<Report> {
  const { from, to } = rangeFor(key)
  // Query a day either side (cheap, uses the index), then filter exactly
  const lo = addDays(from, -1).toISOString()
  const hi = addDays(to, 1).toISOString()
  const inRange = (iso: string) => {
    const t = new Date(iso).getTime()
    return t >= from.getTime() && t < to.getTime()
  }

  const [rawSales, rawPayments, rawReturns, products, stockRows] = await Promise.all([
    db.sales.where("sold_at").between(lo, hi).toArray(),
    db.payments.where("paid_at").between(lo, hi).toArray(),
    db.returns.where("returned_at").between(lo, hi).toArray(),
    db.products.toArray(),
    db.stock.toArray(),
  ])

  const sales = rawSales
    .filter((s) => !s.sync_error && inRange(s.sold_at)) // a rejected sale never happened
    .sort((a, b) => a.sold_at.localeCompare(b.sold_at))
  const payments = rawPayments.filter((p) => inRange(p.paid_at))
  const returnsInRange = rawReturns
    .filter((r) => inRange(r.returned_at))
    .sort((a, b) => a.returned_at.localeCompare(b.returned_at))
  const costOf = new Map(products.map((p) => [p.id, p.cost_pesewas]))

  const receipts = new Map<string, string>()
  for (const s of await db.sales.bulkGet([...new Set(returnsInRange.map((r) => r.sale_id))])) {
    if (s) receipts.set(s.id, s.receipt_no)
  }
  const returns: ReportReturn[] = returnsInRange.map((r) => ({ ...r, receipt: receipts.get(r.sale_id) ?? "" }))

  const dayMap = new Map<string, { total: number; count: number }>()
  const topMap = new Map<string, TopItem>()
  let revenue = 0
  let items = 0
  let profit = 0
  let coveredRevenue = 0
  let uncoveredItems = 0
  let creditGiven = 0
  let cashIn = 0
  let momoIn = 0

  for (const s of sales) {
    revenue += s.total_pesewas
    const k = dayKey(new Date(s.sold_at))
    const d = dayMap.get(k) ?? { total: 0, count: 0 }
    d.total += s.total_pesewas
    d.count += 1
    dayMap.set(k, d)

    if (s.payment_method === "cash") cashIn += s.total_pesewas
    else if (s.payment_method === "momo") momoIn += s.total_pesewas
    else creditGiven += s.total_pesewas

    for (const i of s.items) {
      const line = i.unit_price_pesewas * i.quantity
      items += i.quantity
      // Older sales have no saved cost, so they fall back to the product's current cost
      const cost = i.cost_pesewas ?? (i.product_id ? costOf.get(i.product_id) : undefined)
      if (cost && cost > 0) {
        profit += line - cost * i.quantity
        coveredRevenue += line
      } else {
        uncoveredItems += i.quantity
      }
      const tk = i.product_id ?? i.name
      const t = topMap.get(tk) ?? { key: tk, name: i.name, qty: 0, revenue: 0 }
      t.qty += i.quantity
      t.revenue += line
      topMap.set(tk, t)
    }
  }

  // Returns count on the day they are processed, not the day of the original sale
  const refunds: Report["refunds"] = { count: returns.length, total: 0, cash: 0, momo: 0, debt: 0 }
  for (const r of returns) {
    refunds.total += r.refund_pesewas
    refunds[r.refund_method] += r.refund_pesewas

    const k = dayKey(new Date(r.returned_at))
    const d = dayMap.get(k) ?? { total: 0, count: 0 }
    d.total -= r.refund_pesewas
    dayMap.set(k, d)

    for (const it of r.items) {
      const line = it.unit_price_pesewas * it.quantity
      items -= it.quantity
      const cost = it.cost_pesewas ?? (it.product_id ? costOf.get(it.product_id) : undefined)
      if (cost && cost > 0) {
        // The margin is lost. If the item is damaged and not put back in stock, its cost is lost too.
        profit -= line - (it.restock ? cost * it.quantity : 0)
        coveredRevenue -= line
      } else {
        uncoveredItems -= it.quantity
      }
      const tk = it.product_id ?? it.name
      const t = topMap.get(tk) ?? { key: tk, name: it.name, qty: 0, revenue: 0 }
      t.qty -= it.quantity
      t.revenue -= line
      topMap.set(tk, t)
    }
  }
  cashIn -= refunds.cash
  momoIn -= refunds.momo

  let debtPayments = 0
  for (const p of payments) {
    debtPayments += p.amount_pesewas
    if (p.method === "cash") cashIn += p.amount_pesewas
    else momoIn += p.amount_pesewas
  }

  const days: Report["days"] = []
  for (let d = new Date(from); d < to; d = addDays(d, 1)) {
    const k = dayKey(d)
    days.push({
      key: k,
      label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      ...(dayMap.get(k) ?? { total: 0, count: 0 }),
    })
  }

  const qtyOf = new Map(stockRows.map((r) => [r.product_id, r.qty]))
  let costValue = 0
  let retailValue = 0
  const outOfStock: Report["stock"]["outOfStock"] = []
  for (const p of products) {
    const q = qtyOf.get(p.id) ?? 0
    if (q > 0) {
      costValue += q * p.cost_pesewas
      retailValue += q * p.price_pesewas
    } else {
      outOfStock.push({ id: p.id, name: p.name, qty: q })
    }
  }
  outOfStock.sort((a, b) => a.name.localeCompare(b.name))

  return {
    from,
    to,
    sales,
    returns,
    revenue,
    refunds,
    netRevenue: revenue - refunds.total,
    count: sales.length,
    items,
    average: sales.length ? Math.round(revenue / sales.length) : 0,
    profit,
    coveredRevenue,
    uncoveredItems: Math.max(0, uncoveredItems),
    creditGiven,
    cashIn,
    momoIn,
    debtPayments,
    days,
    top: [...topMap.values()].filter((t) => t.qty > 0),
    stock: { costValue, retailValue, outOfStock },
  }
}

// Names and customers are typed by people, so stop a spreadsheet reading "=..." as a formula
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v)

export function downloadSalesCsv(report: Report) {
  const money = (pesewas: number) => (pesewas / 100).toFixed(2)
  const saleRows = report.sales.flatMap((s) =>
    s.items.map((i) => ({
      date: new Date(s.sold_at).toLocaleString("en-GB"),
      receipt: s.receipt_no,
      payment: s.payment_method,
      customer: safe(s.customer_name ?? ""),
      product: safe(i.name),
      serial: safe((i.serials ?? []).join(" ")),
      quantity: i.quantity,
      unit_price: money(i.unit_price_pesewas),
      line_total: money(i.unit_price_pesewas * i.quantity),
      unit_cost: i.cost_pesewas ? money(i.cost_pesewas) : "",
    })),
  )
  const returnRows = report.returns.flatMap((r) =>
    r.items.map((i) => ({
      date: new Date(r.returned_at).toLocaleString("en-GB"),
      receipt: `${r.receipt} (return)`,
      payment: `refund ${r.refund_method}`,
      customer: "",
      product: safe(i.name),
      serial: safe(i.serial ?? ""),
      quantity: -i.quantity,
      unit_price: money(i.unit_price_pesewas),
      line_total: money(-i.unit_price_pesewas * i.quantity),
      unit_cost: i.cost_pesewas ? money(i.cost_pesewas) : "",
    })),
  )
  const csv = "\uFEFF" + Papa.unparse([...saleRows, ...returnRows]) // the BOM makes Excel read the file as UTF-8
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = `sales-${dayKey(report.from)}-to-${dayKey(addDays(report.to, -1))}.csv`
  a.click()
  URL.revokeObjectURL(url)
}