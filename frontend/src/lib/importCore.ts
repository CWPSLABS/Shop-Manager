import { db } from "./db"
import { revertMovement } from "./StockCore"

export interface ImportItem {
  id: string
  movement_id: string | null
  name: string
  category_id: string | null
  sku: string | null
  barcode: string | null
  price_pesewas: number
  cost_pesewas: number
  opening_qty: number
}

// Takes the given products (and their opening stock) back out of the local data
export async function rollbackImportItems(items: ImportItem[], ids: Set<string>) {
  await db.transaction("rw", db.products, db.stock_movements, db.stock, async () => {
    for (const it of items) {
      if (!ids.has(it.id)) continue
      await db.products.delete(it.id)
      if (it.movement_id) await revertMovement(it.movement_id)
    }
  })
}