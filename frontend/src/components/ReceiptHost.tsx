import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { METHOD_LABEL, formatWhen, warrantyEnd } from "@/lib/receipt"
import type { Sale } from "@/lib/types"

// Printable width: about 72mm for 80mm paper, about 48mm for 58mm paper
const RECEIPT_WIDTH = "72mm"

export default function ReceiptHost() {
  const [sale, setSale] = useState<Sale | null>(null)
  const shop = useLiveQuery(() => db.meta.get("shop_name"), [])

  useEffect(() => {
    const onPrint = (e: Event) => setSale((e as CustomEvent<Sale>).detail)
    const onAfter = () => setSale(null)
    window.addEventListener("print-receipt", onPrint)
    window.addEventListener("afterprint", onAfter)
    return () => {
      window.removeEventListener("print-receipt", onPrint)
      window.removeEventListener("afterprint", onAfter)
    }
  }, [])

  useEffect(() => {
    if (!sale) return
    const t = setTimeout(() => window.print(), 100) // let the receipt render first
    return () => clearTimeout(t)
  }, [sale])

  const root = document.getElementById("print-root")
  if (!sale || !root) return null

  return createPortal(
    <div
      style={{
        width: RECEIPT_WIDTH,
        padding: "2mm",
        color: "#000",
        background: "#fff",
        fontFamily: "monospace",
        fontSize: "12px",
        lineHeight: 1.35,
      }}
    >
      <div style={{ textAlign: "center", fontWeight: 700, fontSize: "14px" }}>{shop?.value ?? ""}</div>
      <div style={{ textAlign: "center" }}>Receipt {sale.receipt_no}</div>
      <div style={{ textAlign: "center", marginBottom: "6px" }}>{formatWhen(sale.sold_at)}</div>
      <hr style={{ border: 0, borderTop: "1px dashed #000" }} />
           {sale.items.map((i, idx) => (
        <div key={idx} style={{ margin: "4px 0" }}>
          <div>{i.name}</div>
          {i.serials && i.serials.length > 0 && <div>S/N: {i.serials.join(", ")}</div>}
          {i.warranty_months ? (
            <div>
              Warranty: {i.warranty_months} months (until {warrantyEnd(sale.sold_at, i.warranty_months)})
            </div>
          ) : null}
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>
              {i.quantity} x {formatMoney(i.unit_price_pesewas)}
            </span>
            <span>{formatMoney(i.unit_price_pesewas * i.quantity)}</span>
          </div>
        </div>
      ))}
      <hr style={{ border: 0, borderTop: "1px dashed #000" }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "14px" }}>
        <span>TOTAL</span>
        <span>{formatMoney(sale.total_pesewas)}</span>
      </div>
      <div>Paid by: {METHOD_LABEL[sale.payment_method]}</div>
      {sale.customer_name && <div>Customer: {sale.customer_name}</div>}
      <div style={{ textAlign: "center", marginTop: "8px" }}>Thank you!</div>
    </div>,
    root,
  )
}