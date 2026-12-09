import Papa from "papaparse"
import { db } from "./db"
import type { ImportItem } from "./importCore"
import { addMovement } from "./StockCore"
import { sync } from "./sync"

export type FieldKey = "name" | "price" | "cost" | "qty" | "category" | "sku" | "barcode"
export type Mapping = Partial<Record<FieldKey, string>> // field -> the column header that holds it

export const FIELDS: { key: FieldKey; label: string; required?: boolean; hints: string[] }[] = [
  { key: "name", label: "Product name", required: true, hints: ["name", "product", "item", "description", "product name", "item name"] },
  { key: "price", label: "Selling price", required: true, hints: ["price", "selling price", "sell price", "unit price", "sp", "retail price"] },
  { key: "cost", label: "Cost price", hints: ["cost", "cost price", "buying price", "cp", "purchase price"] },
  { key: "qty", label: "Quantity in stock", hints: ["qty", "quantity", "stock", "opening stock", "in stock", "balance"] },
  { key: "category", label: "Category", hints: ["category", "type", "group", "department"] },
  { key: "sku", label: "SKU / code", hints: ["sku", "code", "item code", "product code"] },
  { key: "barcode", label: "Barcode", hints: ["barcode", "bar code", "ean", "upc"] },
]

export const MAX_ROWS = 5000

export interface ParsedSheet {
  headers: string[]
  rows: Record<string, string>[]
}

export interface PreparedRow {
  line: number // line in the file (the header is line 1)
  name: string
  price_pesewas: number
  cost_pesewas: number
  qty: number
  category: string | null
  sku: string | null
  barcode: string | null
  problem: string | null // a row with a problem is skipped
}

export function parseSheet(text: string): ParsedSheet {
  const res = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(), // commas, tabs and semicolons are detected automatically
  })
  return { headers: (res.meta.fields ?? []).filter(Boolean), rows: res.data }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()

export function autoMap(headers: string[]): Mapping {
  const mapping: Mapping = {}
  const used = new Set<string>()
  for (const f of FIELDS) {
    const hit = headers.find((h) => !used.has(h) && f.hints.includes(norm(h)))
    if (hit) {
      mapping[f.key] = hit
      used.add(hit)
    }
  }
  return mapping
}

function parseMoney(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.,-]/g, "").replace(/,/g, "") // drops "GH₵" and thousands commas
  if (!cleaned) return null
  const n = Number(cleaned)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}

function parseQty(raw: string): number | null {
  const cleaned = raw.replace(/[^0-9.-]/g, "")
  if (!cleaned) return 0
  const n = Number(cleaned)
  return Number.isInteger(n) && n >= 0 ? n : null
}

export async function prepareRows(rows: Record<string, string>[], mapping: Mapping): Promise<PreparedRow[]> {
  const skus = new Set<string>()
  const barcodes = new Set<string>()
  const names = new Set<string>()
  for (const p of await db.products.toArray()) {
    if (p.sku) skus.add(p.sku)
    if (p.barcode) barcodes.add(p.barcode)
    names.add(p.name.toLowerCase())
  }
  const seenSku = new Map<string, number>()
  const seenBarcode = new Map<string, number>()
  const seenName = new Map<string, number>()

  const get = (row: Record<string, string>, key: FieldKey) => {
    const header = mapping[key]
    return header ? (row[header] ?? "").trim() : ""
  }

  return rows.map((row, idx) => {
    const line = idx + 2
    const name = get(row, "name")
    const lower = name.toLowerCase()
    const price = parseMoney(get(row, "price"))
    const rawCost = get(row, "cost")
    const cost = rawCost === "" ? 0 : parseMoney(rawCost)
    const qty = parseQty(get(row, "qty"))
    const category = get(row, "category")
    const sku = get(row, "sku")
    const barcode = get(row, "barcode")

    let problem: string | null = null
    if (!name) problem = "No product name"
    else if (name.length > 160) problem = "Name is too long"
    else if (price === null) problem = "Price is missing or isn't a number"
    else if (cost === null) problem = "Cost price isn't a number"
    else if (qty === null) problem = "Quantity must be a whole number"
    else if (category.length > 80) problem = "Category name is too long"
    else if (sku.length > 50) problem = "SKU is too long"
    else if (barcode.length > 64) problem = "Barcode is too long"
    else if (sku && skus.has(sku)) problem = `SKU ${sku} is already in your products`
    else if (barcode && barcodes.has(barcode)) problem = `Barcode ${barcode} is already in your products`
    else if (sku && seenSku.has(sku)) problem = `SKU ${sku} is repeated (line ${seenSku.get(sku)})`
    else if (barcode && seenBarcode.has(barcode)) problem = `Barcode ${barcode} is repeated (line ${seenBarcode.get(barcode)})`
    else if (!sku && !barcode && names.has(lower)) problem = "Already in your products"
    else if (!sku && !barcode && seenName.has(lower)) problem = `Same name as line ${seenName.get(lower)}`

    if (!problem) {
      if (sku) seenSku.set(sku, line)
      if (barcode) seenBarcode.set(barcode, line)
      if (!sku && !barcode) seenName.set(lower, line)
    }

    return {
      line,
      name,
      price_pesewas: price ?? 0,
      cost_pesewas: cost ?? 0,
      qty: qty ?? 0,
      category: category || null,
      sku: sku || null,
      barcode: barcode || null,
      problem,
    }
  })
}

// Everything is written in one transaction: either the whole import is saved on the device, or none of it
export async function importProductsLocal(rows: PreparedRow[]) {
  const good = rows.filter((r) => !r.problem)
  if (good.length === 0) throw new Error("There are no valid rows to import")
  if (good.length > MAX_ROWS) throw new Error(`Import up to ${MAX_ROWS} products at a time`)

  const now = new Date().toISOString()
  await db.transaction("rw", [db.products, db.categories, db.stock_movements, db.stock, db.outbox], async () => {
    // New category names are created first (the outbox keeps this order), matched to existing ones ignoring case
    const categoryIds = new Map<string, string>()
    for (const c of await db.categories.toArray()) categoryIds.set(c.name.toLowerCase(), c.id)
    for (const r of good) {
      if (!r.category || categoryIds.has(r.category.toLowerCase())) continue
      const id = crypto.randomUUID()
      categoryIds.set(r.category.toLowerCase(), id)
      await db.categories.add({ id, name: r.category, is_active: true, updated_at: now })
      await db.outbox.add({
        method: "POST",
        path: "/categories",
        body: { id, name: r.category },
        entityId: id,
        label: r.category,
        created_at: Date.now(),
      })
    }

    for (let i = 0; i < good.length; i += 100) {
      const items: ImportItem[] = good.slice(i, i + 100).map((r) => ({
        id: crypto.randomUUID(),
        movement_id: r.qty > 0 ? crypto.randomUUID() : null,
        name: r.name,
        category_id: r.category ? (categoryIds.get(r.category.toLowerCase()) ?? null) : null,
        sku: r.sku,
        barcode: r.barcode,
        price_pesewas: r.price_pesewas,
        cost_pesewas: r.cost_pesewas,
        opening_qty: r.qty,
      }))

      await db.products.bulkAdd(
        items.map((it) => ({
          id: it.id,
          category_id: it.category_id,
          name: it.name,
          sku: it.sku,
          barcode: it.barcode,
          unit: "piece",
          price_pesewas: it.price_pesewas,
          cost_pesewas: it.cost_pesewas,
          is_active: true,
          tracks_serials: false,
          warranty_months: null,
          updated_at: now,
        })),
      )
      for (const it of items) {
        if (it.movement_id) {
          await addMovement({
            id: it.movement_id,
            product_id: it.id,
            sale_id: null,
            quantity_change: it.opening_qty,
            reason: "opening",
            note: "Import",
          })
        }
      }
      await db.outbox.add({
        method: "POST",
        path: "/products/import",
        body: { items },
        entityId: crypto.randomUUID(),
        label: `Import of ${items.length} products`,
        created_at: Date.now(),
      })
    }
  })
  void sync()
  return good.length
}

export function downloadTemplate() {
  const csv =
    "name,price,cost,quantity,category,sku,barcode\n" +
    "Voltic Water 1.5L,10.00,7.00,24,Beverages,VW-15,6001234567890\n" +
    "Phone Case,25,12,10,Accessories,,\n"
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
  const a = document.createElement("a")
  a.href = url
  a.download = "products-template.csv"
  a.click()
  URL.revokeObjectURL(url)
}