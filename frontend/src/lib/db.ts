import Dexie, { type Table } from "dexie"
import type { Category, Customer, Payment, Product, Sale, SaleReturn, StockMovement, Unit } from "./types"

export interface OutboxItem {
  seq?: number
  method: "POST" | "PATCH" | "DELETE"
  path: string
  body?: unknown
  entityId: string
  label: string
  created_at: number
  undo?: unknown // what to put back locally if the server rejects this change
}

export interface MetaItem {
  key: string
  value: string
}

export interface StockRow {
  product_id: string
  qty: number
}

class ShopDB extends Dexie {
  products!: Table<Product, string>
  categories!: Table<Category, string>
  sales!: Table<Sale, string>
  stock_movements!: Table<StockMovement, string>
  stock!: Table<StockRow, string>
  units!: Table<Unit, string>
  customers!: Table<Customer, string>
  payments!: Table<Payment, string>
  returns!: Table<SaleReturn, string>
  outbox!: Table<OutboxItem, number>
  meta!: Table<MetaItem, string>

  constructor() {
    super("shop-manager")
    this.version(1).stores({
      products: "id, name, sku, barcode",
      outbox: "++seq",
      meta: "key",
    })
    this.version(2).stores({
      products: "id, name, sku, barcode, category_id",
      categories: "id, name",
      outbox: "++seq",
      meta: "key",
    })
    this.version(3).stores({
      products: "id, name, sku, barcode, category_id",
      categories: "id, name",
      sales: "id, sold_at",
      outbox: "++seq",
      meta: "key",
    })
    this.version(4).stores({
      products: "id, name, sku, barcode, category_id",
      categories: "id, name",
      sales: "id, sold_at",
      stock_movements: "id, product_id, sale_id",
      stock: "product_id",
      outbox: "++seq",
      meta: "key",
    })
    this.version(5).stores({
      products: "id, name, sku, barcode, category_id",
      categories: "id, name",
      sales: "id, sold_at",
      stock_movements: "id, product_id, sale_id",
      stock: "product_id",
      units: "serial_number, product_id, status",
      outbox: "++seq",
      meta: "key",
    })
    this.version(6).stores({
      products: "id, name, sku, barcode, category_id",
      categories: "id, name",
      sales: "id, sold_at, customer_id",
      stock_movements: "id, product_id, sale_id",
      stock: "product_id",
      units: "serial_number, product_id, status",
      customers: "id, name",
      payments: "id, customer_id, paid_at",
      outbox: "++seq",
      meta: "key",
    })
    this.version(7).stores({
      products: "id, name, sku, barcode, category_id",
      categories: "id, name",
      sales: "id, sold_at, customer_id",
      stock_movements: "id, product_id, sale_id",
      stock: "product_id",
      units: "serial_number, product_id, status",
      customers: "id, name",
      payments: "id, customer_id, paid_at",
      returns: "id, sale_id, customer_id, returned_at",
      outbox: "++seq",
      meta: "key",
    })
  }
}

export const db = new ShopDB()