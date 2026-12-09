import { db } from "./db"
import { revertMovement } from "./StockCore"

// Undoes a return the server rejected (for example because the item had already been returned elsewhere)
export async function rollbackReturn(returnId: string) {
  const ret = await db.returns.get(returnId)
  if (!ret) return
  await db.transaction("rw", db.returns, db.stock_movements, db.stock, db.units, async () => {
    for (const it of ret.items) {
      if (it.movement_id) await revertMovement(it.movement_id)
      if (it.serial) await db.units.update(it.serial, { status: "sold", sale_id: ret.sale_id })
    }
    await db.returns.delete(returnId)
  })
}