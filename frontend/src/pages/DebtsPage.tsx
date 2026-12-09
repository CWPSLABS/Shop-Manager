import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useBalances } from "@/lib/customers"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/money"
import { useShowMore } from "@/lib/useShowMore"
import { cn } from "@/lib/utils"

export default function DebtsPage() {
  const [search, setSearch] = useState("")
  const [showAll, setShowAll] = useState(false)
  const customers = useLiveQuery(() => db.customers.orderBy("name").toArray(), [])
  const balances = useBalances()

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase()
    return (customers ?? [])
      .map((c) => ({ c, bal: balances?.get(c.id) ?? 0 }))
      .filter(
        (r) =>
          (showAll || r.bal !== 0) && (!s || r.c.name.toLowerCase().includes(s) || r.c.phone?.includes(s)),
      )
      .sort((a, b) => b.bal - a.bal)
  }, [customers, balances, search, showAll])

  const owed = useMemo(
    () => [...(balances?.values() ?? [])].filter((b) => b > 0).reduce((a, b) => a + b, 0),
    [balances],
  )

  const { visible, remaining, showMore } = useShowMore(rows, `${search}|${showAll}`)

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <h1 className="text-lg font-semibold">Debts</h1>
        <p className="mt-1 text-xs text-muted-foreground">Owed to you: {formatMoney(owed)}</p>
      </header>

      <div className="space-y-3 p-4">
        <Input
          placeholder="Search name or phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button variant="outline" size="sm" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show only customers with a balance" : "Show all customers"}
        </Button>

        {customers === undefined && <p className="text-sm text-muted-foreground">Loading...</p>}
        {customers && rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {customers.length === 0
              ? "Customers appear here after your first credit sale."
              : "No outstanding debts."}
          </p>
        )}

        <ul className="divide-y rounded-lg border">
          {visible.map(({ c, bal }) => (
            <li key={c.id}>
              <Link to={`/debts/${c.id}`} className="flex items-center justify-between gap-2 p-3 active:bg-muted">
                <div className="min-w-0">
                  <p className="font-medium">{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{c.phone ?? "No phone"}</p>
                </div>
                <p className={cn("font-semibold", bal > 0 && "text-destructive")}>
                  {bal < 0 ? `${formatMoney(-bal)} credit` : formatMoney(bal)}
                </p>
              </Link>
            </li>
          ))}
        </ul>

        {remaining > 0 && (
          <Button variant="outline" className="w-full" onClick={showMore}>
            Show more ({remaining})
          </Button>
        )}
      </div>
    </div>
  )
}