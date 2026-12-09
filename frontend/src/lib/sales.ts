import { db } from "./db"
import { addMovement } from "./StockCore"
import { sync } from "./sync"
import type { PaymentMethod, Sale } from "./types"

export interface CartLine {
  product_id: string
  name: string
  unit_price_pesewas: number
  quantity: number
  serial?: string // set for serial-tracked units (always quantity 1)
  warranty_months?: number | null
  cost_pesewas?: number;
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I

// e.g. 261128-K7P3: date plus a random suffix, so devices never need to coordinate
function newReceiptNo() {
  const d = new Date()
  const date =
    String(d.getFullYear()).slice(2) +
    String(d.getMonth() + 1).padStart(2, "0") +
    String(d.getDate()).padStart(2, "0")
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_CHARS[b % 32]).join("")
  return `${date}-${rand}`
}

export async function createSaleLocal(
  lines: CartLine[]   ,
  payment_method: PaymentMethod,
  customer: { id: string; name: string } | null,
  
): Promise<Sale> {
  if (lines.length === 0) throw new Error("The cart is empty")
  if (payment_method === "credit" && !customer) {
    throw new Error("Choose the customer for a credit sale")
  }
  const buyer = payment_method === "credit" ? customer : null

  const sale: Sale = {
    id: crypto.randomUUID(),
    receipt_no: newReceiptNo(),
    sold_at: new Date().toISOString(),
    payment_method,
    customer_id: buyer?.id ?? null,
    customer_name: buyer?.name ?? null,
    total_pesewas: lines.reduce((s, l) => s + l.unit_price_pesewas * l.quantity, 0),
    items: lines.map((l) => ({
      product_id: l.product_id,
      name: l.name,
      unit_price_pesewas: l.unit_price_pesewas,
      quantity: l.quantity,
      movement_id: crypto.randomUUID(),
      serials: l.serial ? [l.serial] : [],
      warranty_months: l.warranty_months ?? null,
      cost_pesewas: l.cost_pesewas ?? null,
    
    })),
  }

  // Sale, units, stock movements and outbox entry are written together, so they can never get out of step
  await db.transaction("rw", db.sales, db.outbox, db.stock_movements, db.stock, db.units, async () => {
    await db.sales.add(sale)
    for (const i of sale.items) {
      for (const s of i.serials ?? []) {
        const unit = await db.units.get(s)
        if (!unit || unit.status !== "in_stock") throw new Error(`Serial ${s} is no longer in stock`)
        await db.units.update(s, { status: "sold", sale_id: sale.id })
      }
      await addMovement({
        id: i.movement_id!,
        product_id: i.product_id!,
        sale_id: sale.id,
        quantity_change: -i.quantity,
        reason: "sale",
        note: null,
      })
    }
    await db.outbox.add({
      method: "POST",
      path: "/sales",
      body: {
        id: sale.id,
        receipt_no: sale.receipt_no,
        sold_at: sale.sold_at,
        payment_method: sale.payment_method,
        customer_id: sale.customer_id,
        customer_name: sale.customer_name,
        items: sale.items,
      },
      entityId: sale.id,
      label: sale.receipt_no,
      created_at: Date.now(),
    })
  })
  void sync()
  return sale
}