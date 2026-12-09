import { db } from "./db"
import { addMovement } from "./StockCore"
import { sync } from "./sync"
import type { RefundMethod, ReturnItem, Sale, SaleReturn, } from "./types"

export interface ReturnLine {
  item_index: number
  quantity: number
  restock: boolean
}

export async function createReturnLocal(
  sale: Sale,
  lines: ReturnLine[],
  method: RefundMethod,
  note: string,
): Promise<SaleReturn> {
  const chosen = lines.filter((l) => l.quantity > 0)
  if (chosen.length === 0) throw new Error("Choose at least one item to return")
  if (method === "debt" && !sale.customer_id) throw new Error("This sale has no customer to take the refund off")

  // How much of each line has already come back
  const done = new Map<number, number>()
  for (const r of await db.returns.where("sale_id").equals(sale.id).toArray()) {
    for (const it of r.items) done.set(it.item_index, (done.get(it.item_index) ?? 0) + it.quantity)
  }

  const items: ReturnItem[] = chosen.map((l) => {
    const line = sale.items[l.item_index]
    if (!line) throw new Error("That item isn't part of the sale")
    if ((done.get(l.item_index) ?? 0) + l.quantity > line.quantity) {
      throw new Error(`Already returned: ${line.name}`)
    }
    return {
      item_index: l.item_index,
      product_id: line.product_id,
      name: line.name,
      serial: line.serials?.[0] ?? null,
      unit_price_pesewas: line.unit_price_pesewas,
      cost_pesewas: line.cost_pesewas ?? null,
      quantity: l.quantity,
      restock: l.restock,
      movement_id: crypto.randomUUID(),
    }
  })

  const ret: SaleReturn = {
    id: crypto.randomUUID(),
    sale_id: sale.id,
    customer_id: sale.customer_id ?? null,
    refund_method: method,
    refund_pesewas: items.reduce((s, i) => s + i.unit_price_pesewas * i.quantity, 0),
    note: note.trim() || null,
    returned_at: new Date().toISOString(),
    items,
  }

  // Return, stock, serial units and the outbox entry are written together, so they can never get out of step
  await db.transaction("rw", [db.returns, db.stock_movements, db.stock, db.units, db.outbox], async () => {
    await db.returns.add(ret)
    for (const it of items) {
      if (it.restock && it.product_id) {
        await addMovement({
          id: it.movement_id!,
          product_id: it.product_id,
          sale_id: sale.id,
          quantity_change: it.quantity,
          reason: "return",
          note: null,
        })
      }
      if (it.serial) {
        await db.units.update(
          it.serial,
          it.restock ? { status: "in_stock" as const, sale_id: null } : { status: "returned" as const },
        )
        } 
       }
    await db.outbox.add({
      method: "POST",
      path: "/returns",
      body: {
        id: ret.id,
        sale_id: ret.sale_id,
        refund_method: ret.refund_method,
        note: ret.note,
        returned_at: ret.returned_at,
        items: items.map((i) => ({
          item_index: i.item_index,
          quantity: i.quantity,
          restock: i.restock,
          movement_id: i.movement_id,
        })),
      },
      entityId: ret.id,
      label: `Return for ${sale.receipt_no}`,
      created_at: Date.now(),
    })
  })
  void sync()
  return ret
}