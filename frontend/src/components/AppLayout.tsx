import { NavLink, Outlet } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { Menu, Package, Receipt, ShoppingCart, TrendingUp, Wallet } from "lucide-react"
import ReceiptHost from "@/components/ReceiptHost"
import { db } from "@/lib/db"
import { cn } from "@/lib/utils"

const links = [
  { to: "/", label: "Sell", Icon: ShoppingCart, end: true },
  { to: "/history", label: "History", Icon: Receipt, end: false },
  { to: "/products", label: "Products", Icon: Package, end: false },
  { to: "/debts", label: "Debts", Icon: Wallet, end: false },
  { to: "/reports", label: "Reports", Icon: TrendingUp, end: false },
  { to: "/more", label: "Profiles", Icon: Menu, end: false },
]

export default function AppLayout() {
  const role = useLiveQuery(() => db.meta.get("role"), [])
  const visible = links.filter((l) => l.to !== "/reports" || role?.value !== "cashier")

  return (
    <>
      {/* keeps the bottom of every page clear of the tab bar and the iPhone home bar */}
      <div className="pb-[calc(3.5rem_+_env(safe-area-inset-bottom))]">
        <Outlet />
      </div>
      <ReceiptHost />
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl">
          {visible.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium leading-none",
                  isActive ? "text-primary" : "text-muted-foreground",
                )
              }
            >
              <Icon className="size-5" aria-hidden />
              <span className="max-w-full truncate">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </>
  )
}
