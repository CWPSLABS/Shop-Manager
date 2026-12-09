import { db } from "./db"
import type { StockMovement } from "./types"

// Call inside a transaction that includes db.stock_movements and db.stock.
// Skips movements this device already has, which is how the server's copy of our own sales is ignored.
export async function addMovement(m: StockMovement) {
  if (await db.stock_movements.get(m.id)) return
  await db.stock_movements.add(m)
  const cur = await db.stock.get(m.product_id)
  await db.stock.put({ product_id: m.product_id, qty: (cur?.qty ?? 0) + m.quantity_change })
}

export async function applyMovements(rows: StockMovement[]) {
  await db.transaction("rw", db.stock_movements, db.stock, async () => {
    for (const m of rows) await addMovement(m)
  })
}

async function removeMovement(m: StockMovement) {
  await db.stock_movements.delete(m.id)
  const cur = await db.stock.get(m.product_id)
  await db.stock.put({ product_id: m.product_id, qty: (cur?.qty ?? 0) - m.quantity_change })
}

// Used when the server permanently rejects a change, so the local total goes back
export async function revertMovement(id: string) {
  await db.transaction("rw", db.stock_movements, db.stock, async () => {
    const m = await db.stock_movements.get(id)
    if (m) await removeMovement(m)
  })
}

export async function revertSaleMovements(saleId: string) {
  await db.transaction("rw", db.stock_movements, db.stock, async () => {
    for (const m of await db.stock_movements.where("sale_id").equals(saleId).toArray()) {
      await removeMovement(m)
    }
  })
}

// A rejected sale puts its serial numbers back in stock
export async function revertSaleUnits(saleId: string) {
  const sale = await db.sales.get(saleId)
  if (!sale) return
  const serials = sale.items.flatMap((i) => i.serials ?? [])
  await db.transaction("rw", db.units, async () => {
    for (const s of serials) await db.units.update(s, { status: "in_stock", sale_id: null })
  })
}

// A rejected serial-number receipt removes those units and their stock again
export async function revertUnitsReceipt(movementId: string, serials: string[]) {
  await db.transaction("rw", db.units, db.stock_movements, db.stock, async () => {
    await db.units.bulkDelete(serials)
    const m = await db.stock_movements.get(movementId)
    if (m) await removeMovement(m)
  })
}