import { useState } from "react"
import type { FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, tokens } from "@/lib/api"
import { db } from "@/lib/db"
import { signOut } from "@/lib/session"
import type { TokenPair } from "@/lib/types"

const ROLE_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", cashier: "Cashier" }

function ChangePasswordDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [again, setAgain] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (next.length < 8) {
      toast.error("The new password needs at least 8 characters")
      return
    }
    if (next !== again) {
      toast.error("The new passwords don't match")
      return
    }
    setBusy(true)
    try {
      const t = await api<TokenPair>("/auth/change-password", {
        method: "POST",
        body: { current_password: current, new_password: next },
      })
      tokens.set(t.access_token, t.refresh_token) // this phone stays signed in, the others are signed out
      toast.success("Password changed")
      setCurrent("")
      setNext("")
      setAgain("")
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the password")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pw-current">Current password</Label>
            <Input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw-new">New password</Label>
            <Input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw-again">New password again</Label>
            <Input
              id="pw-again"
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Saving..." : "Change password"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function MorePage() {
  const [pwOpen, setPwOpen] = useState(false)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const name = useLiveQuery(() => db.meta.get("full_name"), [])
  const email = useLiveQuery(() => db.meta.get("email"), [])
  const role = useLiveQuery(() => db.meta.get("role"), [])
  const shop = useLiveQuery(() => db.meta.get("shop_name"), [])
  const pending = useLiveQuery(() => db.outbox.count(), [], 0)

  async function logout() {
    if (await signOut()) {
      qc.clear()
      navigate("/login", { replace: true })
    }
  }

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <h1 className="text-lg font-semibold">Management</h1>
      </header>

      <div className="space-y-4 p-4">
        <div className="rounded-lg border p-4">
          <p className="text-xs text-muted-foreground">{shop?.value ?? ""}</p>
          <p className="text-lg font-semibold">{name?.value ?? "Signed in"}</p>
          <p className="text-sm text-muted-foreground">
            {email?.value ?? ""}
            {role ? ` · ${ROLE_LABEL[role.value] ?? role.value}` : ""}
          </p>
        </div>

        {role?.value === "owner" && (
          <Link to="/staff" className="block rounded-lg border p-4 text-sm font-medium active:bg-muted">
            Staff Accounts Page
          </Link>
        )}
        <Link to="/guide" className="block rounded-lg border p-4 text-sm font-medium active:bg-muted">
          How To Use App
        </Link>
        <Button variant="outline" className="w-full" onClick={() => setPwOpen(true)}>
          Change password
        </Button>
        <Button variant="outline" className="w-full" onClick={logout}>
          Log out{pending > 0 ? ` (${pending} unsynced)` : ""}
        </Button>
      </div>

      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </div>
  )
}