import { db } from "./db"
import { addMovement } from "./StockCore"
import { sync } from "./sync"
import type { Product } from "./types"

export interface NewProduct {
  name: string
  price_pesewas: number
  sku: string | null
  barcode: string | null
  category_id: string | null
  tracks_serials: boolean
  warranty_months: number | null
  opening_qty: number // always 0 for serial-tracked products, which receive units instead
  cost_pesewas: number
}

export async function createProductLocal(input: NewProduct) {
  const { opening_qty, ...fields } = input

  if (fields.sku && (await db.products.where("sku").equals(fields.sku).count()) > 0) {
    throw new Error("A product with this SKU already exists")
  }
  if (fields.barcode && (await db.products.where("barcode").equals(fields.barcode).count()) > 0) {
    throw new Error("A product with this barcode already exists")
  }

  const id = crypto.randomUUID()
  const row: Product = {
    unit: "piece",
    //cost_pesewas: 0,
    ...fields,
    id,
    is_active: true,
    updated_at: new Date().toISOString(),
  }

  await db.transaction("rw", db.products, db.outbox, db.stock_movements, db.stock, async () => {
    await db.products.add(row)
    await db.outbox.add({
      method: "POST",
      path: "/products",
      body: { id, ...fields },
      entityId: id,
      label: fields.name,
      created_at: Date.now(),
    })

    if (opening_qty > 0) {
      const movementId = crypto.randomUUID()
      await addMovement({
        id: movementId,
        product_id: id,
        sale_id: null,
        quantity_change: opening_qty,
        reason: "opening",
        note: null,
      })
      // queued after the product, so the server knows the product by the time it arrives
      await db.outbox.add({
        method: "POST",
        path: "/stock/movements",
        body: { id: movementId, product_id: id, quantity_change: opening_qty, reason: "opening" },
        entityId: movementId,
        label: fields.name,
        created_at: Date.now(),
      })
    }
  })
  void sync()
}