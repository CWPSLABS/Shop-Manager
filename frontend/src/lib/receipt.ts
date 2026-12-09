import { formatMoney } from "./money"
import type { Sale } from "./types"

export const METHOD_LABEL = { cash: "Cash", momo: "MoMo", credit: "Credit" } as const

export const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })

export function warrantyDate(soldAt: string, months: number) {
  const d = new Date(soldAt)
  d.setMonth(d.getMonth() + months)
  return d
}

export const warrantyEnd = (soldAt: string, months: number) =>
  warrantyDate(soldAt, months).toLocaleDateString("en-GB")

export function receiptText(sale: Sale, shopName: string) {
  const lines = [
    shopName,
    `Receipt ${sale.receipt_no}`,
    formatWhen(sale.sold_at),
    "",
    ...sale.items.map((i) => {
      let text = `${i.name}\n  ${i.quantity} x ${formatMoney(i.unit_price_pesewas)} = ${formatMoney(i.unit_price_pesewas * i.quantity)}`
      if (i.serials?.length) text += `\n  S/N: ${i.serials.join(", ")}`
      if (i.warranty_months) {
        text += `\n  Warranty: ${i.warranty_months} months (until ${warrantyEnd(sale.sold_at, i.warranty_months)})`
      }
      return text
    }),
    "",
    `TOTAL: ${formatMoney(sale.total_pesewas)}`,
    `Paid by: ${METHOD_LABEL[sale.payment_method]}`,
  ]
  if (sale.customer_name) lines.push(`Customer: ${sale.customer_name}`)
  lines.push("", "Thank you!")
  return lines.join("\n")
}

export const whatsappLink = (sale: Sale, shopName: string) =>
  `https://wa.me/?text=${encodeURIComponent(receiptText(sale, shopName))}`

export const printReceipt = (sale: Sale) =>
  window.dispatchEvent(new CustomEvent<Sale>("print-receipt", { detail: sale }))