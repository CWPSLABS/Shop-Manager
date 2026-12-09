import { useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useLiveQuery } from "dexie-react-hooks"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  FIELDS,
  MAX_ROWS,
  autoMap,
  downloadTemplate,
  importProductsLocal,
  parseSheet,
  prepareRows,
} from "@/lib/importProducts"
import type { Mapping, ParsedSheet } from "@/lib/importProducts"
import { formatMoney } from "@/lib/money"

export default function ImportPage() {
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pasted, setPasted] = useState("")
  const [sheet, setSheet] = useState<ParsedSheet | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [busy, setBusy] = useState(false)

  function load(text: string) {
    const parsed = parseSheet(text)
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      toast.error("No rows found. The first line must be the column names.")
      return
    }
    if (parsed.rows.length > MAX_ROWS) {
      toast.error(`Too many rows. Import up to ${MAX_ROWS} at a time.`)
      return
    }
    setSheet(parsed)
    setMapping(autoMap(parsed.headers))
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    if (/\.xlsx?$/i.test(file.name)) {
      toast.error("In Excel, use File → Save As → CSV, or copy the cells and paste them below.")
      return
    }
    load(await file.text())
  }

  const missing = FIELDS.filter((f) => f.required && !mapping[f.key])
  const prepared = useLiveQuery(
    () => (sheet && missing.length === 0 ? prepareRows(sheet.rows, mapping) : []),
    [sheet, mapping],
  )
  const good = (prepared ?? []).filter((r) => !r.problem)
  const bad = (prepared ?? []).filter((r) => r.problem)

  async function run() {
    setBusy(true)
    try {
      const n = await importProductsLocal(prepared ?? [])
      toast.success(`${n} products imported`)
      navigate("/products")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <header className="sticky top-0 z-10 border-b bg-background p-4">
        <Link to="/products" className="text-xs text-muted-foreground underline">
          Go Back to Products
        </Link>
        <h1 className="text-lg font-semibold">Import products</h1>
      </header>

      <div className="space-y-5 p-4">
        <section className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Upload a CSV file, or copy the cells from Excel or Google Sheets and paste them below. The first row
            must be the column names.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              Download template
            </Button>
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              Choose a CSV file
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv"
              hidden
              onChange={(e) => {
                void onFile(e.target.files?.[0])
                e.target.value = ""
              }}
            />
          </div>
          <textarea
            className="min-h-28 w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-dark"
            placeholder="or paste your rows here"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
          />
          <Button variant="outline" size="sm" disabled={!pasted.trim()} onClick={() => load(pasted)}>
            Read pasted data
          </Button>
        </section>

        {sheet && (
          <>
            <section className="space-y-3">
              <h2 className="text-sm font-semibold">Match your columns</h2>
              {FIELDS.map((f) => (
                <div key={f.key} className="flex items-center justify-between gap-3">
                  <Label htmlFor={`map-${f.key}`} className="shrink-0">
                    {f.label}
                    {f.required ? " *" : ""}
                  </Label>
                  <select
                    id={`map-${f.key}`}
                    className="h-9 w-44 rounded-md border border-input bg-transparent px-2 text-sm"
                    value={mapping[f.key] ?? ""}
                    onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value || undefined })}
                  >
                    <option value="">{f.required ? "Choose a column" : "Not in my file"}</option>
                    {sheet.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </section>

            <section className="space-y-3">
              {missing.length > 0 ? (
                <p className="text-sm text-destructive">
                  Choose the column for: {missing.map((f) => f.label.toLowerCase()).join(", ")}.
                </p>
              ) : (
                <>
                  <p className="text-sm">
                    {good.length} ready to import
                    {bad.length > 0 && <span className="text-destructive"> · {bad.length} will be skipped</span>}
                  </p>

                  {good.length > 0 && (
                    <ul className="divide-y rounded-lg border text-sm">
                      {good.slice(0, 5).map((r) => (
                        <li key={r.line} className="flex justify-between gap-2 p-2">
                          <span className="min-w-0 truncate">
                            {r.name}
                            {r.category ? ` · ${r.category}` : ""}
                          </span>
                          <span className="shrink-0 text-muted-foreground">
                            {formatMoney(r.price_pesewas)} · {r.qty} in stock
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {bad.length > 0 && (
                    <ul className="space-y-1 text-xs text-destructive">
                      {bad.slice(0, 15).map((r) => (
                        <li key={r.line}>
                          Line {r.line}: {r.name || "(no name)"} — {r.problem}
                        </li>
                      ))}
                      {bad.length > 15 && <li>...and {bad.length - 15} more</li>}
                    </ul>
                  )}

                  <Button className="w-full" size="lg" disabled={busy || good.length === 0} onClick={run}>
                    {busy ? "Importing..." : `Import ${good.length} products`}
                  </Button>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}