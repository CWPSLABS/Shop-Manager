import { toast } from "sonner"
import { ApiError, api, tokens } from "./api"
import { db } from "./db"
import { rollbackImportItems } from "./importCore"
import type { ImportItem } from "./importCore"
import { rollbackReturn } from "./returnsCore"
import {
  applyMovements,
  revertMovement,
  revertSaleMovements,
  revertSaleUnits,
  revertUnitsReceipt,
} from "./StockCore"
import type { Category, Customer, Me, Payment, Product, Sale, SaleReturn, StockMovement, Unit } from "./types"
import type { Table } from "dexie"

// Wipe local data when a different shop signs in on this device
export class PendingChangesError extends Error {}

export async function wipeLocalData() {
  const tables: Table[] = [
    db.products,
    db.categories,
    db.sales,
    db.stock_movements,
    db.stock,
    db.units,
    db.customers,
    db.payments,
    db.returns,
    db.outbox,
    db.meta,
  ]
  await db.transaction("rw", tables, async () => {
    for (const t of tables) await t.clear()
  })
}

// Called at sign-in. Another shop or another person on the same phone starts with a clean slate,
// so nobody inherits data they shouldn't see (cost prices, for example).
export async function ensureUser(me: Pick<Me, "id" | "tenant_id" | "role">) {
  const tenant = (await db.meta.get("tenant_id"))?.value
  const user = (await db.meta.get("user_id"))?.value
  // Phones set up before staff accounts have no saved user. Back then only the owner existed.
  const switched = !!tenant && (tenant !== me.tenant_id || (user ? user !== me.id : me.role !== "owner"))

  if (switched && tenant === me.tenant_id) {
    const pending = await db.outbox.count()
    if (pending > 0) {
      const prev = (await db.meta.get("full_name"))?.value ?? "the previous user"
      throw new PendingChangesError(
        `This phone still has ${pending} unsynced change${pending === 1 ? "" : "s"} from ${prev}. ` +
          `Ask them to sign in here once, while online, so it is saved. ` +
          `If you no longer need those changes, you can discard them.`,
      )
    }
  }
  if (switched) await wipeLocalData()
  await db.meta.put({ key: "tenant_id", value: me.tenant_id })
  await db.meta.put({ key: "user_id", value: me.id })
}

// Returns true when the queue is fully drained
async function pushOutbox(): Promise<boolean> {
  for (;;) {
    const item = await db.outbox.orderBy("seq").first()
    if (!item) return true
    try {
      const res = await api<{ rejected?: { id: string; reason: string }[] } | undefined>(item.path, {
        method: item.method,
        body: item.body,
      })
      // An import batch can succeed while the server skips some rows (for example a duplicate SKU)
      if (item.path === "/products/import" && res?.rejected?.length) {
        const items = (item.body as { items: ImportItem[] }).items
        await rollbackImportItems(items, new Set(res.rejected.map((r) => r.id)))
        const why = [...new Set(res.rejected.map((r) => r.reason))].slice(0, 2).join("; ")
        toast.error(`${res.rejected.length} products were not imported: ${why}`)
      }
      await db.outbox.delete(item.seq!)
    } catch (e) {
        const transient =
        !(e instanceof ApiError) || e.status === 0 || e.status === 401 || e.status === 429 || e.status >= 500
      if (transient) return false // retry on the next trigger

      // The server permanently rejected it
      await db.outbox.delete(item.seq!)
      if (item.path === "/sales") {
        // Never delete a sale: keep it, flag it, and put its stock and units back
        await revertSaleMovements(item.entityId)
        await revertSaleUnits(item.entityId)
        await db.sales.update(item.entityId, { sync_error: e.message })
        toast.error(`Sale ${item.label} could not sync: ${e.message}`)
      } else if (item.path === "/stock/units") {
        await revertUnitsReceipt(item.entityId, (item.body as { serials: string[] }).serials)
        toast.error(`Serial numbers for "${item.label}" were not saved: ${e.message}`)
      } else if (item.path === "/stock/movements") {
        await revertMovement(item.entityId)
        toast.error(`Stock change for "${item.label}" was not saved: ${e.message}`)
      } else if (item.path === "/payments") {
        await db.payments.delete(item.entityId)
        toast.error(`A payment was not saved: ${e.message}`)
      } else if (item.path === "/returns") {
        await rollbackReturn(item.entityId)
        toast.error(`${item.label} was not saved: ${e.message}`)
      } else if (item.path === "/products/import") {
        const items = (item.body as { items: ImportItem[] }).items
        await rollbackImportItems(items, new Set(items.map((i) => i.id)))
        toast.error(`${item.label} failed: ${e.message}`)
      } else if (item.method !== "POST" && item.path.startsWith("/products/")) {
        // A rejected edit or delete: put the product back the way it was
        // (unless the server doesn't know the product, for example because its creation was rejected)
        if (item.undo && e.status !== 404) {
          const cur = await db.products.get(item.entityId)
          await db.products.put({ ...cur, ...(item.undo as Partial<Product>) } as Product)
        }
        toast.error(`Change to "${item.label}" was not saved: ${e.message}`)
      } else {
        if (item.method === "POST") {
          const table =
            item.path === "/categories"
              ? db.categories
              : item.path === "/customers"
                ? db.customers
                : db.products
          await table.delete(item.entityId)
        }
        toast.error(`"${item.label}" was not saved: ${e.message}`)
      }
    }
  }
}

async function pullCategories() {
  const since = (await db.meta.get("categories_since"))?.value
  const qs = since ? `?updated_since=${encodeURIComponent(since)}` : ""
  const rows = await api<Category[]>(`/categories${qs}`)
  if (rows.length === 0) return

  await db.transaction("rw", db.categories, db.meta, async () => {
    for (const c of rows) {
      if (c.is_active) await db.categories.put(c)
      else await db.categories.delete(c.id)
    }
    const latest = rows.reduce((m, c) => (c.updated_at > m ? c.updated_at : m), rows[0].updated_at)
    await db.meta.put({ key: "categories_since", value: latest })
  })
}

async function pullProducts() {
  for (;;) {
    const since = (await db.meta.get("products_since"))?.value
    const qs = since ? `?updated_from=${encodeURIComponent(since)}` : ""
    const rows = await api<Product[]>(`/products${qs}`)
    if (rows.length === 0) return

    const latest = rows[rows.length - 1].updated_at
    await db.transaction("rw", db.products, db.meta, async () => {
      for (const p of rows) {
        const cur = await db.products.get(p.id)
        if (cur?.updated_at === p.updated_at) continue // the cursor is inclusive, so the last row comes back each time
        if (p.is_active) await db.products.put(p)
        else await db.products.delete(p.id)
      }
      await db.meta.put({ key: "products_since", value: latest })
    })
    if (rows.length < 500 || latest === since) return // a full page means there may be more
  }
}

async function pullCustomers() {
  for (;;) {
    const since = (await db.meta.get("customers_since"))?.value
    const qs = since ? `?updated_from=${encodeURIComponent(since)}` : ""
    const rows = await api<Customer[]>(`/customers${qs}`)
    if (rows.length === 0) return

    await db.transaction("rw", db.customers, db.meta, async () => {
      for (const c of rows) {
        if (c.is_active) await db.customers.put(c)
        else await db.customers.delete(c.id)
      }
      await db.meta.put({ key: "customers_since", value: rows[rows.length - 1].updated_at! })
    })
    if (rows.length < 500) return
  }
}

async function pullPayments() {
  for (;;) {
    const since = (await db.meta.get("payments_since"))?.value
    const qs = since ? `?created_from=${encodeURIComponent(since)}` : ""
    const rows = await api<Payment[]>(`/payments${qs}`)
    if (rows.length === 0) return

    await db.transaction("rw", db.payments, db.meta, async () => {
      await db.payments.bulkPut(rows)
      await db.meta.put({ key: "payments_since", value: rows[rows.length - 1].created_at! })
    })
    if (rows.length < 500) return
  }
}

async function pullMovements() {
  for (;;) {
    const since = (await db.meta.get("movements_since"))?.value
    const qs = since ? `?created_from=${encodeURIComponent(since)}` : ""
    const rows = await api<StockMovement[]>(`/stock/movements${qs}`)
    if (rows.length === 0) return

    await applyMovements(rows) // movements we already have are skipped
    await db.meta.put({ key: "movements_since", value: rows[rows.length - 1].created_at! })
    if (rows.length < 500) return // a full page means there may be more
  }
}

async function pullUnits() {
  for (;;) {
    const since = (await db.meta.get("units_since"))?.value
    const qs = since ? `?updated_from=${encodeURIComponent(since)}` : ""
    const rows = await api<Unit[]>(`/stock/units${qs}`)
    if (rows.length === 0) return

    await db.transaction("rw", db.units, db.meta, async () => {
      await db.units.bulkPut(rows) // the server's status always wins
      await db.meta.put({ key: "units_since", value: rows[rows.length - 1].updated_at! })
    })
    if (rows.length < 500) return
  }
}

async function pullSales() {
  for (;;) {
    const since = (await db.meta.get("sales_since"))?.value
    const qs = since ? `?created_since=${encodeURIComponent(since)}` : ""
    const rows = await api<Sale[]>(`/sales${qs}`)
    if (rows.length === 0) return

    await db.transaction("rw", db.sales, db.meta, async () => {
      await db.sales.bulkPut(rows)
      await db.meta.put({ key: "sales_since", value: rows[rows.length - 1].created_at! })
    })
    if (rows.length < 500) return
  }
}

async function pullReturns() {
  for (;;) {
    const since = (await db.meta.get("returns_since"))?.value
    const qs = since ? `?created_from=${encodeURIComponent(since)}` : ""
    const rows = await api<SaleReturn[]>(`/returns${qs}`)
    if (rows.length === 0) return

    await db.transaction("rw", db.returns, db.meta, async () => {
      await db.returns.bulkPut(rows)
      await db.meta.put({ key: "returns_since", value: rows[rows.length - 1].created_at! })
    })
    if (rows.length < 500) return
  }
}

async function run() {
  if (!navigator.onLine || !tokens.access) return
  try {
    if (!(await pushOutbox())) {
      await db.meta.put({ key: "server_ok", value: "0" })
      return // don't pull while local changes are still pending
    }
      // Every sync also refreshes who we are: this is how a role change reaches the phone,
    // and how a deactivated account gets signed out (this call fails and the app logs out)
    const me = await api<Me>("/auth/me")
    await db.meta.bulkPut([
      { key: "shop_name", value: me.shop_name },
      { key: "role", value: me.role },
      { key: "full_name", value: me.full_name },
      { key: "email", value: me.email },
    ]) 
    await pullCategories() // categories first, because products point at them
    await pullProducts()
    await pullMovements()
    await pullUnits()
    await pullCustomers()
    await pullPayments()
    await pullSales()
    await pullReturns()
    await db.meta.put({ key: "server_ok", value: "1" })
    await db.meta.put({ key: "last_synced", value: new Date().toISOString() })
  } catch {
    await db.meta.put({ key: "server_ok", value: "0" })
  }
}

let running: Promise<void> | null = null

export function sync(): Promise<void> {
  if (!running) {
    running = run().finally(() => {
      running = null
    })
  }
  return running
}

export function startSync() {
  const trigger = () => void sync()
  const onVisible = () => {
    if (document.visibilityState === "visible") trigger()
  }
  window.addEventListener("online", trigger)
  document.addEventListener("visibilitychange", onVisible)
  const timer = setInterval(trigger, 30_000)
  trigger()
  return () => {
    window.removeEventListener("online", trigger)
    document.removeEventListener("visibilitychange", onVisible)
    clearInterval(timer)
  }
}