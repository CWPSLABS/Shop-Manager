import { db } from "./db"
import { addMovement } from "./StockCore"
import { sync } from "./sync"
import type { MovementReason, StockMovement } from "./types"

export async function adjustStockLocal(
  productId: string,
  change: number,
  reason: Exclude<MovementReason, "sale" | "return">,
  note: string,
  label: string,
) {
  if (!Number.isInteger(change) || change === 0) throw new Error("Enter a whole number that isn't zero")
  if (reason !== "adjustment" && change < 0) throw new Error("Quantity must be positive")

  const id = crypto.randomUUID()
  const movement: StockMovement = {
    id,
    product_id: productId,
    sale_id: null,
    quantity_change: change,
    reason,
    note: note.trim() || null,
  }

  await db.transaction("rw", db.stock_movements, db.stock, db.outbox, async () => {
    await addMovement(movement)
    await db.outbox.add({
      method: "POST",
      path: "/stock/movements",
      body: { id, product_id: productId, quantity_change: change, reason, note: movement.note },
      entityId: id,
      label,
      created_at: Date.now(),
    })
  })
  void sync()
}

// Receive units with serial numbers / IMEIs: one stock movement of +N plus N unit records
export async function receiveUnitsLocal(
  productId: string,
  rawSerials: string[],
  reason: "opening" | "purchase",
  note: string,
  label: string,
) {
  const serials = [...new Set(rawSerials.map((s) => s.trim().toUpperCase()).filter(Boolean))]
  if (serials.length === 0) throw new Error("Enter at least one serial number")
  if (serials.some((s) => s.length > 64)) throw new Error("A serial number is too long")

  const known = (await db.units.bulkGet(serials)).filter(Boolean)
  if (known.length > 0) {
    throw new Error(`Already registered: ${known.slice(0, 3).map((u) => u!.serial_number).join(", ")}`)
  }

  const id = crypto.randomUUID()
  const cleanNote = note.trim() || null
  await db.transaction("rw", db.units, db.stock_movements, db.stock, db.outbox, async () => {
    await db.units.bulkAdd(
      serials.map((s) => ({
        serial_number: s,
        product_id: productId,
        status: "in_stock" as const,
        sale_id: null,
      })),
    )
    await addMovement({
      id,
      product_id: productId,
      sale_id: null,
      quantity_change: serials.length,
      reason,
      note: cleanNote,
    })
    await db.outbox.add({
      method: "POST",
      path: "/stock/units",
      body: { id, product_id: productId, serials, reason, note: cleanNote },
      entityId: id,
      label,
      created_at: Date.now(),
    })
  })
  void sync()
  return serials.length
}