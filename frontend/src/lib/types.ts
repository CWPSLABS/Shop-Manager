export interface TokenPair {
  access_token: string
  refresh_token: string
}

export interface Product {
  id: string
  category_id: string | null
  name: string
  sku: string | null
  barcode: string | null
  unit: string
  price_pesewas: number
  cost_pesewas: number
  is_active: boolean
  updated_at: string
  tracks_serials: boolean
  warranty_months: number | null

}


export interface Category {
  id: string
  name: string
  is_active: boolean
  updated_at: string
}


export interface SaleItem {
  product_id: string | null
  name: string
  unit_price_pesewas: number
  quantity: number
  serials?: string[]
  warranty_months?: number | null

}

export type PaymentMethod = "cash" | "momo" | "credit"

export interface Sale {
  id: string
  receipt_no: string
  sold_at: string
  payment_method: PaymentMethod
  customer_name: string | null
  customer_id?: string | null
  total_pesewas: number
  items: SaleItem[]
  created_at?: string // set by the server
  sync_error?: string // set locally if the server permanently rejected it
}


export interface SaleItem {
  product_id: string | null
  name: string
  unit_price_pesewas: number
  quantity: number
  movement_id?: string
  cost_pesewas?: number | null
}

export type MovementReason = "opening" | "purchase" | "adjustment" | "sale" | "return"

export interface StockMovement {
  id: string
  product_id: string
  sale_id: string | null
  quantity_change: number
  reason: MovementReason
  note: string | null
  created_at?: string
}


export interface Unit {
  serial_number: string
  product_id: string
  status: "in_stock" | "sold" | "returned"
  sale_id: string | null
  updated_at?: string
}


export interface Customer {
  id: string
  name: string
  phone: string | null
  is_active: boolean
  updated_at?: string
}

export interface Payment {
  id: string
  customer_id: string
  amount_pesewas: number
  method: "cash" | "momo"
  note: string | null
  paid_at: string
  created_at?: string
}



export type RefundMethod = "cash" | "momo" | "debt"

export interface ReturnItem {
  item_index: number
  product_id: string | null
  name: string
  serial: string | null
  unit_price_pesewas: number
  cost_pesewas: number | null
  quantity: number
  restock: boolean
  movement_id?: string // local only
}

export interface SaleReturn {
  id: string
  sale_id: string
  customer_id: string | null
  refund_method: RefundMethod
  refund_pesewas: number
  note: string | null
  returned_at: string
  items: ReturnItem[]
  created_at?: string
}

export interface Me {
  id: string
  tenant_id: string
  shop_name: string
  full_name: string
  email: string
  role: "owner" | "manager" | "cashier"
}

export interface StaffMember {
  id: string
  full_name: string
  email: string
  role: "owner" | "manager" | "cashier"
  is_active: boolean
  created_at: string
}

