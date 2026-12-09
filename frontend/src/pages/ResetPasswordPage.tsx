import { useState } from "react"
import type { FormEvent } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get("token") ?? ""
  const navigate = useNavigate()
  const [pw, setPw] = useState("")
  const [again, setAgain] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (pw.length < 8) {
      toast.error("The new password needs at least 8 characters")
      return
    }
    if (pw !== again) {
      toast.error("The two passwords don't match")
      return
    }
    setBusy(true)
    try {
      const res = await api<{ detail: string }>("/auth/reset-password", {
        method: "POST",
        body: { token, new_password: pw },
      })
      toast.success(res.detail)
      navigate("/login", { replace: true })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Choose a new password</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!token ? (
            <p className="text-sm text-destructive">This link is incomplete. Open the link from your email again.</p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="rp-new">New password</Label>
                <Input
                  id="rp-new"
                  type="password"
                  autoComplete="new-password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rp-again">New password again</Label>
                <Input
                  id="rp-again"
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
          )}
          <Link to="/forgot-password" className="block text-center text-sm text-muted-foreground underline">
            Need a new link?
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}