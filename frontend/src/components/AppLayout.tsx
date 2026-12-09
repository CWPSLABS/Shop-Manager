import { NavLink, Outlet } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import ReceiptHost from "@/components/ReceiptHost"
import { db } from "@/lib/db"
import { cn } from "@/lib/utils"

const links = [
  { to: "/", label: "Sell Product", end: true },
  { to: "/history", label: "Sales History", end: false },
  { to: "/products", label: "Create Product", end: false },
  { to: "/debts", label: "Customer Debts", end: false },
  { to: "/reports", label: "Reports Page", end: false },
  { to: "/more", label: "Management", end: false },
]

export default function AppLayout() {
  const role = useLiveQuery(() => db.meta.get("role"), [])
  const visible = links.filter((l) => l.to !== "/reports" || role?.value !== "cashier")

  return (
    <>
      <Outlet />
      <ReceiptHost />
      <nav className="fixed inset-x-0 bottom-0 z-20 flex h-14 border-t bg-background">
        {visible.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              cn(
                "flex flex-1 items-center justify-center text-xs font-medium sm:text-sm",
                isActive ? "text-primary" : "text-muted-foreground",
              )
            }
          >
            {l.label}
          </NavLink>
        ))}
      </nav>
    </>
  )
}