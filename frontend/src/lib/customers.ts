import { useLiveQuery } from "dexie-react-hooks"
import { db } from "./db"
import { sync } from "./sync"
import type { Customer, Payment } from "./types"

// What the credit checkout hands back: an existing customer, or a new one still to be created
export type CustomerChoice = { id: string; name: string } | { id: null; name: string; phone: string }

export async function createCustomerLocal(rawName: string, rawPhone: string): Promise<Customer> {
  const name = rawName.trim()
  if (!name) throw new Error("Enter the customer's name")
  const phone = rawPhone.trim() || null

  // Reuse an identical customer instead of creating a duplicate
  const existing = await db.customers
    .filter((c) => c.name.toLowerCase() === name.toLowerCase() && (c.phone ?? null) === phone)
    .first()
  if (existing) return existing

  const customer: Customer = { id: crypto.randomUUID(), name, phone, is_active: true }
  await db.transaction("rw", db.customers, db.outbox, async () => {
    await db.customers.add(customer)
    await db.outbox.add({
      method: "POST",
      path: "/customers",
      body: { id: customer.id, name, phone },
      entityId: customer.id,
      label: name,
      created_at: Date.now(),
    })
  })
  void sync()
  return customer
}

export async function recordPaymentLocal(
  customerId: string,
  amountPesewas: number,
  method: "cash" | "momo",
  note: string,
) {
  if (!Number.isInteger(amountPesewas) || amountPesewas <= 0) throw new Error("Enter an amount above zero")

  const payment: Payment = {
    id: crypto.randomUUID(),
    customer_id: customerId,
    amount_pesewas: amountPesewas,
    method,
    note: note.trim() || null,
    paid_at: new Date().toISOString(),
  }
  await db.transaction("rw", db.payments, db.outbox, async () => {
    await db.payments.add(payment)
    await db.outbox.add({
      method: "POST",
      path: "/payments",
      body: payment,
      entityId: payment.id,
      label: "Payment",
      created_at: Date.now(),
    })
  })
  void sync()
}

// Balance per customer = credit sales minus payments. Positive means they owe the shop.
export function useBalances() {
  return useLiveQuery(async () => {
    const [sales, payments, returns] = await Promise.all([
      db.sales.where("customer_id").above("").toArray(), // only sales linked to a customer
      db.payments.toArray(),
      db.returns.toArray(),
    ])
    const balances = new Map<string, number>()
    for (const s of sales) {
      if (s.sync_error || !s.customer_id) continue // a rejected sale never charged anyone
      balances.set(s.customer_id, (balances.get(s.customer_id) ?? 0) + s.total_pesewas)
    }
    for (const p of payments) {
      balances.set(p.customer_id, (balances.get(p.customer_id) ?? 0) - p.amount_pesewas)
    }
    // Goods returned against a debt reduce it. A cash or MoMo refund leaves the balance alone:
    // the customer gets their money back, so what they owe doesn't change.
    for (const r of returns) {
      if (r.refund_method === "debt" && r.customer_id) {
        balances.set(r.customer_id, (balances.get(r.customer_id) ?? 0) - r.refund_pesewas)
      }
    }
    return balances
  }, [])
}

// WhatsApp wants the number in international form without the plus sign (Ghana: 024... becomes 23324...)
export function waPhone(phone: string) {
  const digits = phone.replace(/\D/g, "")
  if (digits.startsWith("233")) return digits
  if (digits.startsWith("0")) return `233${digits.slice(1)}`
  return digits
}