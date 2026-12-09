import { useState } from "react"
import type { FormEvent } from "react"
import { Link } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"
import { db } from "@/lib/db"
import type { StaffMember } from "@/lib/types"
import { useOnline } from "@/lib/useOnline"
import { cn } from "@/lib/utils"

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789" // no look-alikes
const generatePassword = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => CHARS[b % CHARS.length]).join("")

const ROLE_LABEL = { owner: "Owner", manager: "Manager", cashier: "Cashier" } as const
const ROLE_HELP = {
  manager: "Can sell, manage products and stock, process returns and see reports.",
  cashier: "Can sell and take customer payments. No reports, cost prices or stock changes.",
} as const

type Assignable = "manager" | "cashier"

function Credentials({
  name,
  email,
  password,
  onDone,
}: {
  name: string
  email: string
  password: string
  onDone: () => void
}) {
  const shop = useLiveQuery(() => db.meta.get("shop_name"), [])
  const text =
    `Hello ${name}, here is your login for ${shop?.value ?? "the shop"}:\n` +
    `Website: ${window.location.origin}\nEmail: ${email}\nPassword: ${password}\n` +
    `Please change your password under More → Change password after you sign in.`

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Copied")
    } catch {
      toast.error("Could not copy. Select the details and copy them by hand.")
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Send these details to {name}. The password isn't shown again.
      </p>
      <pre className="whitespace-pre-wrap rounded-lg border p-3 text-xs">{text}</pre>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={copy}>
          Copy
        </Button>
        <Button variant="outline" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank")}>
          WhatsApp
        </Button>
      </div>
      <Button className="w-full" onClick={onDone}>
        Done
      </Button>
    </div>
  )
}

function AddStaffDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const qc = useQueryClient()
  const fresh = () => ({ full_name: "", email: "", password: generatePassword(), role: "cashier" as Assignable })
  const [f, setF] = useState(fresh)
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null)

  const create = useMutation({
    mutationFn: () =>
      api<StaffMember>("/staff", {
        method: "POST",
        body: { ...f, full_name: f.full_name.trim(), email: f.email.trim() },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["staff"] })
      setCreated({ name: f.full_name.trim(), email: f.email.trim().toLowerCase(), password: f.password })
    },
    onError: (e) => toast.error(e.message),
  })

  function close() {
    setCreated(null)
    setF(fresh())
    onOpenChange(false)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (f.full_name.trim().length < 2 || !f.email.includes("@") || f.password.length < 8) {
      toast.error("Enter a name, an email and a password of at least 8 characters")
      return
    }
    create.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{created ? "Account created" : "Add staff member"}</DialogTitle>
        </DialogHeader>
        {created ? (
          <Credentials {...created} onDone={close} />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="st-name">Name</Label>
              <Input id="st-name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-email">Email (their login)</Label>
              <Input
                id="st-email"
                type="email"
                value={f.email}
                onChange={(e) => setF({ ...f, email: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                No email? Make one up, like ama@yourshop.com.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-role">Role</Label>
              <select
                id="st-role"
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                value={f.role}
                onChange={(e) => setF({ ...f, role: e.target.value as Assignable })}
              >
                <option value="cashier">Cashier</option>
                <option value="manager">Manager</option>
              </select>
              <p className="text-xs text-muted-foreground">{ROLE_HELP[f.role]}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-pw">Temporary password</Label>
              <div className="flex gap-2">
                <Input id="st-pw" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
                <Button type="button" variant="outline" onClick={() => setF({ ...f, password: generatePassword() })}>
                  New
                </Button>
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={create.isPending}>
              {create.isPending ? "Creating..." : "Create account"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

// Mount it with key={member.id} so the form starts from that person's details
function EditStaffDialog({ member, onClose }: { member: StaffMember | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState(member?.full_name ?? "")
  const [role, setRole] = useState<Assignable>(member?.role === "manager" ? "manager" : "cashier")
  const [active, setActive] = useState(member?.is_active ?? true)
  const [password, setPassword] = useState("")
  const [reset, setReset] = useState<{ name: string; email: string; password: string } | null>(null)

  const save = useMutation({
    mutationFn: (changes: Record<string, unknown>) =>
      api<StaffMember>(`/staff/${member!.id}`, { method: "PATCH", body: changes }),
    onSuccess: (_data, changes) => {
      void qc.invalidateQueries({ queryKey: ["staff"] })
      if (typeof changes.password === "string" && member) {
        setReset({ name: member.full_name, email: member.email, password: changes.password })
      } else {
        toast.success("Saved")
        onClose()
      }
    },
    onError: (e) => toast.error(e.message),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!member) return
    const changes: Record<string, unknown> = {}
    if (name.trim() !== member.full_name) changes.full_name = name.trim()
    if (role !== member.role) changes.role = role
    if (active !== member.is_active) changes.is_active = active
    if (password) {
      if (password.length < 8) {
        toast.error("The new password needs at least 8 characters")
        return
      }
      changes.password = password
    }
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    save.mutate(changes)
  }

  return (
    <Dialog open={member !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{reset ? "Password reset" : member?.full_name}</DialogTitle>
        </DialogHeader>
        {reset ? (
          <Credentials {...reset} onDone={onClose} />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-xs text-muted-foreground">{member?.email}</p>
            <div className="space-y-1.5">
              <Label htmlFor="ed-name">Name</Label>
              <Input id="ed-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ed-role">Role</Label>
              <select
                id="ed-role"
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                value={role}
                onChange={(e) => setRole(e.target.value as Assignable)}
              >
                <option value="cashier">Cashier</option>
                <option value="manager">Manager</option>
              </select>
              <p className="text-xs text-muted-foreground">{ROLE_HELP[role]}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              Account is active
            </label>
            {!active && (
              <p className="text-xs text-destructive">They are signed out and can't sign in until you turn this on.</p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="ed-pw">Reset password (optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="ed-pw"
                  placeholder="Leave empty to keep it"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}>
                  New
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">A reset signs them out on every phone.</p>
            </div>
            <Button type="submit" className="w-full" disabled={save.isPending}>
              {save.isPending ? "Saving..." : "Save"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default function StaffPage() {
  const role = useLiveQuery(() => db.meta.get("role"), [])
  const online = useOnline()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<StaffMember | null>(null)
  const isOwner = role?.value === "owner"

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["staff"],
    queryFn: () => api<StaffMember[]>("/staff"),
    enabled: isOwner,
  })

  if (role && !isOwner) {
    return <p className="p-4 text-sm text-muted-foreground">Only the owner can manage staff.</p>
  }

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <Link to="/more" className="text-xs text-muted-foreground underline">
          Go Back to Management
        </Link>
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Staff</h1>
          <Button disabled={!online} onClick={() => setAdding(true)}>
            Add Staff
          </Button>
        </div>
      </header>

      <div className="space-y-3 p-4">
        {!online && <p className="text-sm text-muted-foreground">You need a connection to manage staff.</p>}
        {isLoading && <p className="text-sm text-muted-foreground">Loading...</p>}
        {error && (
          <div className="space-y-2">
            <p className="text-sm text-destructive">{error.message}</p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        )}

        <ul className="divide-y rounded-lg border">
          {data?.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                disabled={m.role === "owner"}
                onClick={() => setEditing(m)}
                className="flex w-full items-center justify-between gap-2 p-3 text-left active:bg-muted disabled:active:bg-transparent"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.full_name}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                </div>
                <span className={cn("shrink-0 text-xs", m.is_active ? "text-muted-foreground" : "text-destructive")}>
                  {m.is_active ? ROLE_LABEL[m.role] : "Deactivated"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <AddStaffDialog open={adding} onOpenChange={setAdding} />
      <EditStaffDialog key={editing?.id ?? "none"} member={editing} onClose={() => setEditing(null)} />
    </div>
  )
}