
import * as React from "react"
import Papa from "papaparse"
import { RiUploadLine, RiFileTextLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { Input } from "@/components/Input"
import { StatusMessage, type Status } from "./StatusMessage"
import { importCsv } from "@/actions/import"
import { IMPORT_TARGETS, TARGET_BY_ID, autoMap } from "@/lib/importTargets"
import { cx } from "@/lib/utils"

const NONE = "__none__"

export function CsvImporter({
  workspaceId,
  defaultDate,
}: {
  workspaceId: string
  defaultDate: string
}) {
  const [targetId, setTargetId] = React.useState(IMPORT_TARGETS[0].id)
  const [filename, setFilename] = React.useState<string | null>(null)
  const [headers, setHeaders] = React.useState<string[]>([])
  const [rows, setRows] = React.useState<Record<string, string>[]>([])
  const [mapping, setMapping] = React.useState<Record<string, string>>({})
  const [date, setDate] = React.useState(defaultDate)
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, startTransition] = React.useTransition()

  const target = TARGET_BY_ID[targetId]

  function handleFile(file: File) {
    setStatus(null)
    // Parsing in the browser means the mapping UI can show real headers and
    // sample values before anything is written.
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: (result) => {
        const fields = result.meta.fields ?? []
        if (fields.length === 0) {
          setStatus({ ok: false, error: "No columns found in that file." })
          return
        }
        setFilename(file.name)
        setHeaders(fields)
        setRows(result.data)
        setMapping(autoMap(target, fields))
      },
      error: (err) =>
        setStatus({ ok: false, error: `Could not read the file: ${err.message}` }),
    })
  }

  function changeTarget(id: string) {
    setTargetId(id)
    if (headers.length) setMapping(autoMap(TARGET_BY_ID[id], headers))
  }

  function submit() {
    setStatus(null)
    startTransition(async () => {
      const result = await importCsv({
        workspaceId,
        targetId,
        filename: filename ?? "upload.csv",
        mapping,
        rows,
        defaultDate: date,
      })
      setStatus(
        result.ok
          ? { ok: true, message: result.message }
          : { ok: false, error: result.error },
      )
      if (result.ok) {
        setFilename(null)
        setHeaders([])
        setRows([])
        setMapping({})
      }
    })
  }

  const mapped = target.fields.filter((f) => mapping[f.key]).length
  const missingRequired = target.fields
    .filter((f) => f.required && !mapping[f.key])
    .map((f) => f.label)

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="importTarget">What are you importing?</Label>
        <SelectNative
          id="importTarget"
          value={targetId}
          onChange={(e) => changeTarget(e.target.value)}
          className="mt-1.5"
        >
          {IMPORT_TARGETS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </SelectNative>
        <p className="mt-1.5 text-xs text-(--muted-2) dark:text-(--fg-3)">
          {target.description}
        </p>
      </div>

      <label
        className={cx(
          "flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-6 py-8 text-center transition-colors",
          "border-(--line-strong) hover:border-(--line-strong) hover:bg-(--raised) dark:border-(--line-strong) dark:hover:border-(--line-strong) dark:hover:bg-(--raised)",
        )}
      >
        <input
          type="file"
          accept=".csv,.tsv,text/csv"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) handleFile(file)
            e.target.value = ""
          }}
        />
        {filename ? (
          <>
            <RiFileTextLine className="size-6 text-(--fg-3)" aria-hidden />
            <span className="mt-2 text-sm font-medium text-(--fg) dark:text-(--fg)">
              {filename}
            </span>
            <span className="mt-0.5 text-xs text-(--muted-2)">
              {rows.length} rows · {headers.length} columns · click to replace
            </span>
          </>
        ) : (
          <>
            <RiUploadLine className="size-6 text-(--fg-3)" aria-hidden />
            <span className="mt-2 text-sm font-medium text-(--fg) dark:text-(--fg)">
              Choose a CSV
            </span>
            <span className="mt-0.5 text-xs text-(--muted-2)">
              Straight from Ahrefs or Semrush. Columns are matched automatically.
            </span>
          </>
        )}
      </label>

      {headers.length > 0 && (
        <>
          <div>
            <p className="mb-2 text-sm font-medium text-(--fg) dark:text-(--fg)">
              Column mapping{" "}
              <span className="font-normal text-(--muted-2)">
                ({mapped} of {target.fields.length} matched)
              </span>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {target.fields.map((field) => (
                <div key={field.key}>
                  <Label htmlFor={`map-${field.key}`}>
                    {field.label}
                    {field.required && (
                      <span className="ml-1 text-(--bad-text) dark:text-(--bad-text)">*</span>
                    )}
                  </Label>
                  <SelectNative
                    id={`map-${field.key}`}
                    value={mapping[field.key] ?? NONE}
                    onChange={(e) =>
                      setMapping((m) => {
                        const next = { ...m }
                        if (e.target.value === NONE) delete next[field.key]
                        else next[field.key] = e.target.value
                        return next
                      })
                    }
                    className="mt-1.5"
                  >
                    <option value={NONE}>Not in this file</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </SelectNative>
                  {mapping[field.key] && rows[0] && (
                    <p className="mt-1 truncate text-xs text-(--muted-2) dark:text-(--muted-2)">
                      e.g. {String(rows[0][mapping[field.key]] ?? "").slice(0, 40) || "(empty)"}
                    </p>
                  )}
                  {field.help && !mapping[field.key] && (
                    <p className="mt-1 text-xs text-(--muted-2) dark:text-(--muted-2)">
                      {field.help}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {!mapping.date && (
            <div className="max-w-xs">
              <Label htmlFor="defaultDate">Date for every row</Label>
              <Input
                id="defaultDate"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5"
              />
              <p className="mt-1 text-xs text-(--muted-2) dark:text-(--muted-2)">
                This file has no date column, so every row is recorded against
                this date.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={submit}
              isLoading={pending}
              disabled={missingRequired.length > 0}
            >
              Import {rows.length} rows
            </Button>
            {missingRequired.length > 0 && (
              <p className="text-xs text-(--warn-text) dark:text-(--warn-text)">
                Still need a column for: {missingRequired.join(", ")}
              </p>
            )}
          </div>
        </>
      )}

      <StatusMessage state={status} />
    </div>
  )
}
