import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import { Link, useParams } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { recordPaymentLocal, waPhone } from "@/lib/customers"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { formatWhen } from "@/lib/receipt"
import { cn } from "@/lib/utils"

function PaymentDialog({
  customerId,
  balance,
  open,
  onOpenChange,
}: {
  customerId: string
  balance: number
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState<"cash" | "momo">("cash")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const value = parseFloat(amount)
    if (Number.isNaN(value) || value <= 0) {
      toast.error("Enter an amount above zero")
      return
    }
    setBusy(true)
    try {
      await recordPaymentLocal(customerId, Math.round(value * 100), method, note)
      toast.success("Payment recorded")
      setAmount("")
      setNote("")
      setMethod("cash")
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the payment")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pay-amount">Amount (GH₵)</Label>
            <Input
              id="pay-amount"
              inputMode="decimal"
              placeholder="50.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
            />
            {balance > 0 && (
              <button
                type="button"
                className="text-xs underline text-muted-foreground"
                onClick={() => setAmount((balance / 100).toFixed(2))}
              >
                Pay the full balance ({formatMoney(balance)})
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant={method === "cash" ? "default" : "outline"} onClick={() => setMethod("cash")}>
              Cash
            </Button>
            <Button type="button" variant={method === "momo" ? "default" : "outline"} onClick={() => setMethod("momo")}>
              MoMo
            </Button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pay-note">Note (optional)</Label>
            <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving..." : "Save payment"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function CustomerPage() {
  const { id = "" } = useParams()
  const [payOpen, setPayOpen] = useState(false)

  const customer = useLiveQuery(() => db.customers.get(id), [id])
  const sales = useLiveQuery(() => db.sales.where("customer_id").equals(id).toArray(), [id])
  const payments = useLiveQuery(() => db.payments.where("customer_id").equals(id).toArray(), [id])
  const shop = useLiveQuery(() => db.meta.get("shop_name"), [])
  const returns = useLiveQuery(() => db.returns.where("customer_id").equals(id).toArray(), [id])
  
  const { entries, balance } = useMemo(() => {
    const list = [
      ...(sales ?? [])
        .filter((s) => !s.sync_error)
        .map((s) => ({ key: s.id, at: s.sold_at, label: `Sale ${s.receipt_no}`, amount: s.total_pesewas })),
      ...(payments ?? []).map((p) => ({
        key: p.id,
        at: p.paid_at,
        label: `Payment (${p.method === "momo" ? "MoMo" : "Cash"})${p.note ? ` · ${p.note}` : ""}`,
        amount: -p.amount_pesewas,
      })),
      ...(returns ?? [])
        .filter((r) => r.refund_method === "debt")
        .map((r) => ({ key: r.id, at: r.returned_at, label: "Returned goods", amount: -r.refund_pesewas })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())

    let running = 0
    const withBalance = list.map((e) => {
      running += e.amount
      return { ...e, balance: running }
    })
    return { entries: withBalance.reverse(), balance: running } // newest first
  }, [sales, payments, returns])

  if (customer === undefined) return <p className="p-4 text-sm text-muted-foreground">Loading...</p>
  if (customer === null || customer === undefined) {
    return (
      <div className="p-4">
        <p className="text-sm text-muted-foreground">Customer not found.</p>
        <Link to="/debts" className="text-sm underline">
          Back to debts
        </Link>
      </div>
    )
  }

  const reminder =
    `Hello ${customer.name}, this is a reminder from ${shop?.value ?? "the shop"} ` +
    `that you have an outstanding balance of ${formatMoney(balance)}. Thank you.`
  const reminderLink = `https://wa.me/${customer.phone ? waPhone(customer.phone) : ""}?text=${encodeURIComponent(reminder)}`

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <Link to="/debts" className="text-xs text-muted-foreground underline">
          Back to Debts
        </Link>
        <h1 className="text-lg font-semibold">{customer.name}</h1>
        <p className="text-xs text-muted-foreground">{customer.phone ?? "No phone number"}</p>
      </header>

      <div className="space-y-4 p-4">
        <div className="rounded-lg border p-4">
          <p className="text-xs text-muted-foreground">{balance < 0 ? "Credit balance" : "Owes"}</p>
          <p className={cn("text-2xl font-semibold", balance > 0 && "text-destructive")}>
            {formatMoney(Math.abs(balance))}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => setPayOpen(true)}>Record payment</Button>
          <Button
            variant="outline"
            disabled={balance <= 0}
            onClick={() => window.open(reminderLink, "_blank")}
          >
            WhatsApp reminder
          </Button>
        </div>

        {entries.length === 0 && <p className="text-sm text-muted-foreground">No activity yet.</p>}
        <ul className="divide-y rounded-lg border">
          {entries.map((e) => (
            <li key={e.key} className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{e.label}</p>
                <p className="text-xs text-muted-foreground">{formatWhen(e.at)}</p>
              </div>
              <div className="text-right">
                <p className={cn("text-sm font-semibold", e.amount < 0 && "text-green-600")}>
                  {e.amount < 0 ? "−" : "+"}
                  {formatMoney(Math.abs(e.amount))}
                </p>
                <p className="text-xs text-muted-foreground">Balance {formatMoney(e.balance)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <PaymentDialog customerId={customer.id} balance={balance} open={payOpen} onOpenChange={setPayOpen} />
    </div>
  )
}