import { db } from "./db"
import { sync } from "./sync"

export interface ProductChanges {
  name: string
  category_id: string | null
  price_pesewas: number
  cost_pesewas: number
  sku: string | null
  barcode: string | null
  warranty_months: number | null
}

// Returns false when nothing actually changed
export async function updateProductLocal(id: string, next: ProductChanges): Promise<boolean> {
  const cur = await db.products.get(id)
  if (!cur) throw new Error("This product no longer exists")

  // Only the fields that really changed are saved and sent, so edits from two phones don't overwrite each other
  const before = cur as unknown as Record<string, unknown>
  const changes: Record<string, unknown> = {}
  const undo: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(next)) {
    const old = before[key] ?? null
    if (value !== old) {
      changes[key] = value
      undo[key] = old
    }
  }
  if (Object.keys(changes).length === 0) return false

  if (
    typeof changes.sku === "string" &&
    (await db.products.where("sku").equals(changes.sku).filter((p) => p.id !== id).count()) > 0
  ) {
    throw new Error("Another product already uses this SKU")
  }
  if (
    typeof changes.barcode === "string" &&
    (await db.products.where("barcode").equals(changes.barcode).filter((p) => p.id !== id).count()) > 0
  ) {
    throw new Error("Another product already uses this barcode")
  }

  await db.transaction("rw", db.products, db.outbox, async () => {
    await db.products.update(id, changes)
    await db.outbox.add({
      method: "PATCH",
      path: `/products/${id}`,
      body: changes,
      entityId: id,
      label: cur.name,
      undo,
      created_at: Date.now(),
    })
  })
  void sync()
  return true
}

// Deactivates the product: it disappears from selling and lists, but past sales keep their details
export async function deleteProductLocal(id: string) {
  const cur = await db.products.get(id)
  if (!cur) return
  await db.transaction("rw", db.products, db.outbox, async () => {
    await db.products.delete(id)
    await db.outbox.add({
      method: "DELETE",
      path: `/products/${id}`,
      entityId: id,
      label: cur.name,
      undo: cur,
      created_at: Date.now(),
    })
  })
  void sync()
}