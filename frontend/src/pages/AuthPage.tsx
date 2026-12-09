import { useState } from "react"
import type { ChangeEvent, FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, tokens } from "@/lib/api"
import { db } from "@/lib/db"
import { PendingChangesError, ensureUser, sync, wipeLocalData } from "@/lib/sync"
import type { Me, TokenPair } from "@/lib/types"
import { Link, useNavigate } from "react-router-dom"

export default function AuthPage() {
  const [mode, setMode] = useState<"login" | "signup">("login")
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [f, setF] = useState({ shop_name: "", full_name: "", email: "", password: "" })
  const navigate = useNavigate()
  const qc = useQueryClient()

  const bind = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [key]: e.target.value }),
  })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setBlocked(null)
    try {
      const body = mode === "login" ? { email: f.email, password: f.password } : f
      const t = await api<TokenPair>(mode === "login" ? "/auth/login" : "/auth/signup", {
        method: "POST",
        body,
      })
      tokens.set(t.access_token, t.refresh_token)
      try {
        const me = await api<Me>("/auth/me")
        await ensureUser(me)
        await db.meta.bulkPut([
          { key: "shop_name", value: me.shop_name },
          { key: "role", value: me.role },
          { key: "full_name", value: me.full_name },
          { key: "email", value: me.email },
        ])
      } catch (err) {
        tokens.clear() // don't stay half signed in
        throw err
      }
      qc.clear()
      void sync()
      navigate("/", { replace: true })
    } catch (err) {
      if (err instanceof PendingChangesError) setBlocked(err.message)
      else toast.error(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBusy(false)
    }
  }

  async function discard() {
    if (!confirm("Discard the unsynced changes on this phone? This can't be undone.")) return
    await wipeLocalData()
    setBlocked(null)
    toast.success("Cleared. You can sign in now.")
  }

  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{mode === "login" ? "Sign in" : "Create your shop"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            {mode === "signup" && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="shop_name">Shop name</Label>
                  <Input id="shop_name" required minLength={2} {...bind("shop_name")} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="full_name">Your name</Label>
                  <Input id="full_name" required minLength={2} {...bind("full_name")} />
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required autoComplete="email" {...bind("email")} />
              {mode === "signup" && (
                <p className="text-xs text-muted-foreground">
                  Use an email you can open. It's how you get back in if you forget your password.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                {...bind("password")}
              />
            </div>
              {mode === "login" && (
              <Link to="/forgot-password" className="block text-right text-sm text-muted-foreground underline">
                Forgot Password? Click Here
              </Link>
            )}
            {blocked && (
              <div className="space-y-2 rounded-lg border border-destructive p-3 text-sm">
                <p>{blocked}</p>
                <Button type="button" variant="outline" className="w-full text-destructive" onClick={discard}>
                  Discard those changes
                </Button>
              </div>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
            </Button>
            <button
              type="button"
              className="w-full text-sm text-muted-foreground underline"
              onClick={() => setMode(mode === "login" ? "signup" : "login")}
            >
              {mode === "login" ? "New shop? Create an account" : "Already have an account? Sign in"}
            </button>
            <Link to="/guide" className="block text-center text-sm text-muted-foreground underline">
              New here? Read the quick guide
            </Link>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}