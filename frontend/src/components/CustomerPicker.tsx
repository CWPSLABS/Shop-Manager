import { useState } from "react"
import { useLiveQuery } from "dexie-react-hooks"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { CustomerChoice } from "@/lib/customers"
import { db } from "@/lib/db"

export default function CustomerPicker({
  value,
  onChange,
}: {
  value: CustomerChoice | null
  onChange: (v: CustomerChoice | null) => void
}) {
  const [q, setQ] = useState("")
  const [adding, setAdding] = useState(false)
  const [phone, setPhone] = useState("")
  const customers = useLiveQuery(() => db.customers.orderBy("name").toArray(), []) ?? []

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{value.name}</p>
          <p className="text-xs text-muted-foreground">
                        {value.id === null
              ? `New customer${value.phone ? ` · ${value.phone}` : ""}`
              : "Existing customer"}
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(null)}>
          Change
        </Button>
      </div>
    )
  }

  const s = q.trim().toLowerCase()
  const matches = (
    s ? customers.filter((c) => c.name.toLowerCase().includes(s) || c.phone?.includes(s)) : customers
  ).slice(0, 5)
  const exact = customers.some((c) => c.name.toLowerCase() === s)

  return (
    <div className="space-y-2">
      <Label htmlFor="cust-q">Customer</Label>
      <Input
        id="cust-q"
        placeholder="Search by name or phone"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setAdding(false)
        }}
      />
      {matches.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {matches.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="w-full p-3 text-left text-sm active:bg-muted"
                onClick={() => onChange({ id: c.id, name: c.name })}
              >
                {c.name}
                {c.phone ? ` · ${c.phone}` : ""}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim() && !exact && !adding && (
        <Button type="button" variant="outline" className="w-full" onClick={() => setAdding(true)}>
          Add “{q.trim()}” as a new customer
        </Button>
      )}
      {adding && (
        <div className="space-y-2 rounded-lg border p-3">
          <Label htmlFor="cust-phone">Phone (optional)</Label>
          <Input
            id="cust-phone"
            inputMode="tel"
            placeholder="024 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Button
            type="button"
            className="w-full"
            onClick={() => {
              onChange({ id: null, name: q.trim(), phone: phone.trim() })
              setAdding(false)
              setQ("")
              setPhone("")
            }}
          >
            Use this customer
          </Button>
        </div>
      )}
    </div>
  )
}