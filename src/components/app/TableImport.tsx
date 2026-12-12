
import * as React from "react"
import Papa from "papaparse"
import {
  RiCheckLine,
  RiDownloadLine,
  RiFileExcel2Line,
  RiUploadLine,
} from "@remixicon/react"
import { Button } from "@/components/Button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/Dialog"
import { Input } from "@/components/Input"
import { SelectNative } from "@/components/SelectNative"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/Table"
import {
  checkTableImport,
  runTableImport,
  type ImportCheck,
} from "@/actions/tableImport"
import {
  ENTITY_COPY,
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
  combineSheets,
  gridToRows,
  matchColumns,
  parseRows,
  targetFromString,
  templateCsv,
  type ColumnMatch,
  type CustomFieldRef,
  type ImportEntity,
  type Mapping,
  type ParseOutcome,
  type SheetTable,
} from "@/lib/tableImport"
import { cx, focusRing } from "@/lib/utils"
import { StatusMessage, type Status } from "./StatusMessage"

const dialogClass =
  "max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-3xl"

/** Select value for "make a new field from this column". */
const NEW = "__new__"

/** The table being imported: one tab, or several stacked together. */
type Sheet = { filename: string; headers: string[]; rows: Record<string, string>[]; tabs: string[] }

/** Every tab in the file that has rows. A CSV is a single tab. */
type Workbook = { filename: string; tabs: SheetTable[] }

/** One column's choice on the matching screen. */
type Choice = {
  /** A target string, NEW, or "" while undecided. */
  value: string
  newLabel: string
  via: ColumnMatch["via"]
}

type Step = "file" | "tabs" | "match" | "preview" | "done"

async function readFile(file: File): Promise<Workbook> {
  const name = file.name.toLowerCase()
  let grids: { name: string; grid: unknown[][] }[]
  if (name.endsWith(".xlsx")) {
    const { default: readXlsxFile } = await import("read-excel-file/browser")
    const sheets = await readXlsxFile(file)
    grids = sheets.map((s) => ({ name: s.sheet, grid: s.data as unknown[][] }))
  } else if (name.endsWith(".xls") || name.endsWith(".numbers")) {
    throw new Error("Save it as an Excel (.xlsx) or CSV file first, then choose it again.")
  } else {
    const text = await file.text()
    const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" })
    grids = [{ name: file.name.replace(/\.[^.]+$/, ""), grid: result.data }]
  }
  const tabs = grids
    .map(({ name: tabName, grid }) => ({ name: tabName.trim() || "Untitled tab", ...gridToRows(grid) }))
    .filter((t) => t.headers.length > 0 && t.rows.length > 0)
  if (tabs.length === 0) throw new Error("That file has no rows to import.")
  return { filename: file.name, tabs }
}

function tooManyRows(count: number) {
  return `That's ${count.toLocaleString("en")} rows. Import up to ${MAX_IMPORT_ROWS.toLocaleString("en")} at a time.`
}

/** One tab is used as it is; several get a "Tab name" column in front. */
function toSheet(filename: string, tabs: SheetTable[]): Sheet {
  if (tabs.length === 1) return { filename, headers: tabs[0].headers, rows: tabs[0].rows, tabs: [tabs[0].name] }
  return { filename, ...combineSheets(tabs), tabs: tabs.map((t) => t.name) }
}

function downloadTemplate(entity: ImportEntity) {
  const blob = new Blob([templateCsv(entity)], { type: "text/csv" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = ENTITY_COPY[entity].templateName
  a.click()
  URL.revokeObjectURL(url)
}

export function ImportDialog({
  entity,
  workspaceId,
  customFields,
  memory,
}: {
  entity: ImportEntity
  workspaceId: string
  customFields: CustomFieldRef[]
  memory: Record<string, string>
}) {
  const [open, setOpen] = React.useState(false)
  const copy = ENTITY_COPY[entity]
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <RiUploadLine className="mr-1 size-4" aria-hidden />
          Import
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Import {copy.plural}</DialogTitle>
          <DialogDescription className="sr-only">
            Bring {copy.plural} in from a spreadsheet and choose where each column goes.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <ImportFlow
            entity={entity}
            workspaceId={workspaceId}
            customFields={customFields}
            memory={memory}
            onClose={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ImportFlow({
  entity,
  workspaceId,
  customFields,
  memory,
  onClose,
}: {
  entity: ImportEntity
  workspaceId: string
  customFields: CustomFieldRef[]
  memory: Record<string, string>
  onClose: () => void
}) {
  const [step, setStep] = React.useState<Step>("file")
  const [workbook, setWorkbook] = React.useState<Workbook | null>(null)
  const [sheet, setSheet] = React.useState<Sheet | null>(null)
  const [choices, setChoices] = React.useState<Record<string, Choice>>({})
  const [status, setStatus] = React.useState<Status>(null)
  const [reading, setReading] = React.useState(false)

  function startMatching(next: Sheet) {
    // A column with nothing in it has nothing to import, so it starts skipped.
    const empty = new Set(next.headers.filter((h) => next.rows.every((r) => !(r[h] ?? "").trim())))
    const matches = matchColumns(
      entity,
      next.headers.filter((h) => !empty.has(h)),
      customFields,
      memory,
    )
    const matched = new Map(matches.map((m) => [m.header, m]))
    setChoices(
      Object.fromEntries(
        next.headers.map((header) => matched.get(header) ?? { header, target: { type: "skip" as const }, via: "name" as const }).map((m) => [
          m.header,
          {
            value: m.target ? (m.target.type === "custom" ? `custom:${m.target.id}` : m.target.type === "field" ? m.target.key : "skip") : "",
            newLabel: m.header,
            via: m.via,
          },
        ]),
      ),
    )
    setSheet(next)
    setStep("match")
  }

  async function handleFile(file: File) {
    setStatus(null)
    setReading(true)
    try {
      const book = await readFile(file)
      setWorkbook(book)
      if (book.tabs.length > 1) {
        setStep("tabs")
      } else {
        const total = book.tabs[0].rows.length
        if (total > MAX_IMPORT_ROWS) throw new Error(tooManyRows(total))
        startMatching(toSheet(book.filename, book.tabs))
      }
    } catch (error) {
      setStatus({ ok: false, error: error instanceof Error ? error.message : "Could not read that file." })
    } finally {
      setReading(false)
    }
  }

  if (step === "file" || !workbook) {
    return <FileStep entity={entity} reading={reading} status={status} onFile={handleFile} />
  }
  if (step === "tabs") {
    return (
      <TabsStep
        entity={entity}
        workbook={workbook}
        initial={sheet?.tabs}
        onBack={() => setStep("file")}
        onNext={(tabs) => startMatching(toSheet(workbook.filename, tabs))}
      />
    )
  }
  if (!sheet) return null
  if (step === "match") {
    return (
      <MatchStep
        entity={entity}
        sheet={sheet}
        customFields={customFields}
        choices={choices}
        setChoices={setChoices}
        onBack={() => setStep(workbook.tabs.length > 1 ? "tabs" : "file")}
        onNext={() => setStep("preview")}
      />
    )
  }
  return (
    <PreviewStep
      entity={entity}
      workspaceId={workspaceId}
      sheet={sheet}
      customFields={customFields}
      choices={choices}
      done={step === "done"}
      onBack={() => setStep("match")}
      onDone={() => setStep("done")}
      onClose={onClose}
    />
  )
}

/* ------------------------------------------------------------------ */
/* 1. Choose a file                                                    */
/* ------------------------------------------------------------------ */

function FileStep({
  entity,
  reading,
  status,
  onFile,
}: {
  entity: ImportEntity
  reading: boolean
  status: Status
  onFile: (file: File) => void
}) {
  const [dragging, setDragging] = React.useState(false)
  const copy = ENTITY_COPY[entity]
  return (
    <div className="mt-4 space-y-4">
      <label
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const file = e.dataTransfer.files?.[0]
          if (file) onFile(file)
        }}
        className={cx(
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors",
          dragging
            ? "border-blue-500 bg-blue-500/5"
            : "border-(--line-strong) hover:border-(--line-strong) hover:bg-(--ink)/[0.02]",
        )}
      >
        <input
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          disabled={reading}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onFile(file)
            e.target.value = ""
          }}
        />
        <RiFileExcel2Line className="size-7 text-(--muted-2)" aria-hidden />
        <span className="mt-2 text-sm font-medium text-(--fg)">
          {reading ? "Reading the file…" : "Choose a spreadsheet or drop it here"}
        </span>
        <span className="mt-1 text-xs text-(--muted-2)">
          Excel (.xlsx) or CSV. From Google Sheets, use File, Download, then either one.
        </span>
      </label>

      <StatusMessage state={status} />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-(--muted-2)">
        <span>Any column names work. You choose where each one goes next.</span>
        <button
          type="button"
          onClick={() => downloadTemplate(entity)}
          className={cx("inline-flex items-center gap-1 rounded text-(--fg-3) hover:text-(--fg)", focusRing)}
        >
          <RiDownloadLine className="size-3.5" aria-hidden />
          Download a blank {copy.noun} template
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 1b. Choose tabs (Excel files with more than one)                    */
/* ------------------------------------------------------------------ */

function TabsStep({
  entity,
  workbook,
  initial,
  onBack,
  onNext,
}: {
  entity: ImportEntity
  workbook: Workbook
  initial?: string[]
  onBack: () => void
  onNext: (tabs: SheetTable[]) => void
}) {
  const [picked, setPicked] = React.useState<Set<string>>(
    () => new Set(initial ?? workbook.tabs.map((t) => t.name)),
  )
  const chosen = workbook.tabs.filter((t) => picked.has(t.name))
  const total = chosen.reduce((sum, t) => sum + t.rows.length, 0)
  const all = chosen.length === workbook.tabs.length
  const toggle = (name: string) =>
    setPicked((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-(--fg-3)">
          <span className="font-medium text-(--fg)">{workbook.filename}</span> has {workbook.tabs.length} tabs.
          Choose the ones to import.
        </p>
        <button
          type="button"
          onClick={() => setPicked(all ? new Set() : new Set(workbook.tabs.map((t) => t.name)))}
          className={cx("rounded text-xs text-(--fg-3) underline underline-offset-2 hover:text-(--fg)", focusRing)}
        >
          {all ? "Clear all" : "Select all"}
        </button>
      </div>

      <ul className="max-h-[50vh] divide-y divide-(--line) overflow-y-auto rounded-lg border border-(--line)">
        {workbook.tabs.map((tab) => {
          const id = `tab-${tab.name.replace(/[^a-z0-9]/gi, "-")}`
          return (
            <li key={tab.name}>
              <label htmlFor={id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-(--ink)/[0.02]">
                <input
                  id={id}
                  type="checkbox"
                  checked={picked.has(tab.name)}
                  onChange={() => toggle(tab.name)}
                  className="size-4 shrink-0 rounded border-(--line-strong) bg-transparent text-blue-500 focus:ring-blue-500"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-(--fg)">{tab.name}</span>
                  <span className="block truncate text-xs text-(--muted-2)" title={tab.headers.join(", ")}>
                    {tab.headers.slice(0, 6).join(" · ")}
                    {tab.headers.length > 6 ? ` · +${tab.headers.length - 6} more` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-(--muted-2)">
                  {tab.rows.length.toLocaleString("en")} row{tab.rows.length === 1 ? "" : "s"}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      <p className="text-xs text-(--muted-2)">
        Each row keeps the name of its tab. On the next screen you choose where that goes
        {entity === "keyword" ? " (Topic, unless you pick something else)" : ""}.
      </p>
      {total > MAX_IMPORT_ROWS && <p className="text-xs text-(--warn-text)">{tooManyRows(total)}</p>}

      <div className="flex items-center justify-end gap-2">
        <Button variant="secondary" onClick={onBack}>Back</Button>
        <Button onClick={() => onNext(chosen)} disabled={chosen.length === 0 || total > MAX_IMPORT_ROWS}>
          {chosen.length === 0
            ? "Choose at least one tab"
            : `Continue with ${chosen.length} tab${chosen.length === 1 ? "" : "s"} (${total.toLocaleString("en")} rows)`}
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 2. Match columns                                                    */
/* ------------------------------------------------------------------ */

function samples(rows: Record<string, string>[], header: string) {
  const out: string[] = []
  for (const row of rows) {
    const value = (row[header] ?? "").trim()
    if (value && !out.includes(value)) out.push(value.length > 28 ? `${value.slice(0, 27)}…` : value)
    if (out.length === 3) break
  }
  return out
}

function MatchStep({
  entity,
  sheet,
  customFields,
  choices,
  setChoices,
  onBack,
  onNext,
}: {
  entity: ImportEntity
  sheet: Sheet
  customFields: CustomFieldRef[]
  choices: Record<string, Choice>
  setChoices: React.Dispatch<React.SetStateAction<Record<string, Choice>>>
  onBack: () => void
  onNext: () => void
}) {
  const fields = IMPORT_FIELDS[entity]
  const keyField = fields.find((f) => f.required)!

  function choose(header: string, value: string) {
    setChoices((current) => {
      const next = { ...current }
      // A field takes one column, so picking it here frees it elsewhere.
      if (value && value !== "skip" && value !== NEW) {
        for (const [other, choice] of Object.entries(next)) {
          if (other !== header && choice.value === value) next[other] = { ...choice, value: "", via: null }
        }
      }
      next[header] = { ...next[header], value, via: null }
      return next
    })
  }

  const entries = sheet.headers.map((h) => [h, choices[h]] as const)
  const auto = entries.filter(([, c]) => c.value && c.via).length
  const undecided = entries.filter(([, c]) => !c.value).length
  const hasKey = entries.some(([, c]) => c.value === keyField.key)
  const blankNew = entries.some(([, c]) => c.value === NEW && !c.newLabel.trim())
  const newLabels = entries.filter(([, c]) => c.value === NEW).map(([, c]) => c.newLabel.trim().toLowerCase())
  const clashingNew =
    new Set(newLabels).size !== newLabels.length ||
    newLabels.some((l) => customFields.some((f) => f.label.toLowerCase() === l) || fields.some((f) => f.label.toLowerCase() === l))

  const used = new Set(entries.map(([, c]) => c.value))

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-(--fg-3)">
        <span className="font-medium text-(--fg)">{sheet.filename}</span>
        {" · "}
        {sheet.tabs.length > 1 ? `${sheet.tabs.length} tabs · ` : ""}
        {sheet.rows.length.toLocaleString("en")} rows · {sheet.headers.length} columns
      </p>

      <div className="overflow-hidden rounded-lg border border-(--line)">
        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)] gap-3 border-b border-(--line) bg-(--sunken) px-3 py-2 text-xs font-medium text-(--muted-2) sm:grid">
          <span>Your column</span>
          <span>Sample values</span>
          <span>Goes into</span>
        </div>
        <ul className="divide-y divide-(--line)">
          {entries.map(([header, choice]) => {
            const id = `map-${header.replace(/[^a-z0-9]/gi, "-")}`
            const sample = samples(sheet.rows, header)
            return (
              <li
                key={header}
                className="grid grid-cols-1 gap-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)] sm:items-center sm:gap-3"
              >
                <label htmlFor={id} className="flex min-w-0 items-center gap-2">
                  <MatchDot choice={choice} />
                  <span className="truncate text-sm font-medium text-(--fg)" title={header}>{header}</span>
                </label>
                <span className="truncate text-xs text-(--muted-2)" title={sample.join(" · ")}>
                  {sample.length ? sample.join(" · ") : "Empty column"}
                </span>
                <div className="min-w-0 space-y-1.5">
                  <SelectNative
                    id={id}
                    value={choice.value}
                    onChange={(e) => choose(header, e.target.value)}
                    className={cx("h-8 py-1 text-sm", !choice.value && "border-(--warn)/50 dark:border-(--warn)/50")}
                  >
                    <option value="" disabled>Choose…</option>
                    <optgroup label="App fields">
                      {fields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                          {f.required ? " (required)" : ""}
                          {used.has(f.key) && choice.value !== f.key ? " (in use)" : ""}
                        </option>
                      ))}
                    </optgroup>
                    {customFields.length > 0 && (
                      <optgroup label="Your fields">
                        {customFields.map((f) => (
                          <option key={f.id} value={`custom:${f.id}`}>
                            {f.label}
                            {used.has(`custom:${f.id}`) && choice.value !== `custom:${f.id}` ? " (in use)" : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Other">
                      <option value={NEW}>+ Create a new field</option>
                      <option value="skip">Don&apos;t import this column</option>
                    </optgroup>
                  </SelectNative>
                  {choice.value === NEW && (
                    <Input
                      aria-label={`Name for the new field from ${header}`}
                      value={choice.newLabel}
                      maxLength={60}
                      placeholder="Field name"
                      onChange={(e) =>
                        setChoices((c) => ({ ...c, [header]: { ...c[header], newLabel: e.target.value } }))
                      }
                      className="h-8 py-1 text-sm"
                    />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1.5 text-(--good-text)">
          <RiCheckLine className="size-3.5" aria-hidden />
          {auto} matched automatically
        </span>
        {undecided > 0 && (
          <span className="inline-flex items-center gap-1.5 text-(--warn-text)">
            <span className="size-2 rounded-full bg-(--warn)" aria-hidden />
            {undecided} need{undecided === 1 ? "s" : ""} your choice
          </span>
        )}
        {undecided > 0 && (
          <button
            type="button"
            onClick={() =>
              setChoices((c) =>
                Object.fromEntries(Object.entries(c).map(([h, v]) => [h, v.value ? v : { ...v, value: "skip" }])),
              )
            }
            className={cx("rounded text-(--fg-3) underline underline-offset-2 hover:text-(--fg)", focusRing)}
          >
            Skip the rest
          </button>
        )}
      </div>

      {!hasKey && (
        <p className="text-xs text-(--warn-text)">Choose which column holds the {keyField.label.toLowerCase()}.</p>
      )}
      {blankNew && <p className="text-xs text-(--warn-text)">Give each new field a name.</p>}
      {clashingNew && !blankNew && (
        <p className="text-xs text-(--warn-text)">A new field has the same name as another field. Pick that field instead, or rename it.</p>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button variant="secondary" onClick={onBack}>Back</Button>
        <Button onClick={onNext} disabled={undecided > 0 || !hasKey || blankNew || clashingNew}>
          Continue to preview
        </Button>
      </div>
    </div>
  )
}

function MatchDot({ choice }: { choice: Choice }) {
  if (!choice.value) {
    return <span className="size-2 shrink-0 rounded-full bg-(--warn)" title="Needs your choice" aria-label="Needs your choice" />
  }
  if (choice.via) {
    return (
      <RiCheckLine
        className="size-3.5 shrink-0 text-(--good-text)"
        aria-label={choice.via === "memory" ? "Matched from your last import" : "Matched automatically"}
      />
    )
  }
  return <RiCheckLine className="size-3.5 shrink-0 text-(--fg-3)" aria-label="Chosen by you" />
}

/* ------------------------------------------------------------------ */
/* 3. Preview and import                                               */
/* ------------------------------------------------------------------ */

function toMapping(choices: Record<string, Choice>): Mapping {
  const mapping: Mapping = {}
  for (const [header, choice] of Object.entries(choices)) {
    const target =
      choice.value === NEW ? { type: "new" as const, label: choice.newLabel.trim() } : targetFromString(choice.value)
    if (target) mapping[header] = target
  }
  return mapping
}

function toWire(choices: Record<string, Choice>) {
  return Object.fromEntries(
    Object.entries(choices).map(([h, c]) => [h, c.value === NEW ? `new:${c.newLabel.trim()}` : c.value]),
  )
}

function PreviewStep({
  entity,
  workspaceId,
  sheet,
  customFields,
  choices,
  done,
  onBack,
  onDone,
  onClose,
}: {
  entity: ImportEntity
  workspaceId: string
  sheet: Sheet
  customFields: CustomFieldRef[]
  choices: Record<string, Choice>
  done: boolean
  onBack: () => void
  onDone: () => void
  onClose: () => void
}) {
  const fields = IMPORT_FIELDS[entity]
  const keyField = fields.find((f) => f.required)!
  const copy = ENTITY_COPY[entity]
  const mapping = React.useMemo(() => toMapping(choices), [choices])

  const outcome: ParseOutcome = React.useMemo(
    () => parseRows(entity, sheet.rows, mapping, (header) => header),
    [entity, sheet.rows, mapping],
  )

  const [check, setCheck] = React.useState<ImportCheck | null>(null)
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, startTransition] = React.useTransition()

  React.useEffect(() => {
    let live = true
    checkTableImport({
      workspaceId,
      entity,
      keys: outcome.rows.map((r) => r.values[keyField.key] as string),
      keywords:
        entity === "content"
          ? outcome.rows
              .filter((r) => typeof r.values.targetKeyword === "string")
              .map((r) => r.values.targetKeyword as string)
          : undefined,
    })
      .then((result) => live && setCheck(result))
      .catch(() => live && setCheck({ existing: [], newKeywords: 0 }))
    return () => {
      live = false
    }
  }, [workspaceId, entity, outcome, keyField.key])

  const existing = new Set(check?.existing ?? [])
  const existingCount = outcome.rows.filter((r) =>
    existing.has(String(r.values[keyField.key]).toLowerCase()),
  ).length
  const newCount = outcome.rows.length - existingCount
  const skipped = outcome.skippedEmpty + outcome.skippedRepeat
  const willWrite = entity === "keyword" ? outcome.rows.length : newCount

  // Columns shown in the sample table, in file order.
  const columns = sheet.headers
    .map((header) => ({ header, target: mapping[header] }))
    .filter((c) => c.target && c.target.type !== "skip")
  const columnLabel = (header: string) => {
    const target = mapping[header]
    if (target?.type === "field") return fields.find((f) => f.key === target.key)?.label ?? header
    if (target?.type === "custom") return customFields.find((f) => f.id === target.id)?.label ?? header
    if (target?.type === "new") return target.label
    return header
  }
  const cell = (row: ParseOutcome["rows"][number], header: string) => {
    const target = mapping[header]
    if (target?.type === "field") {
      const value = row.values[target.key]
      if (value === null || value === undefined) return ""
      const field = fields.find((f) => f.key === target.key)
      if (field?.kind === "choice") return field.choices?.find((c) => c.id === value)?.label ?? String(value)
      if (typeof value === "number") return value.toLocaleString("en")
      return value
    }
    return row.custom[header] ?? ""
  }

  function submit() {
    setStatus(null)
    const keep = new Set(columns.map((c) => c.header))
    const rows = sheet.rows.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([h]) => keep.has(h))),
    )
    const wire = Object.fromEntries(Object.entries(toWire(choices)))
    startTransition(async () => {
      try {
        const result = await runTableImport({ workspaceId, entity, filename: sheet.filename, mapping: wire, rows })
        setStatus(result)
        if (result.ok) onDone()
      } catch {
        setStatus({ ok: false, error: "The import didn't go through. Nothing was saved, so you can try again." })
      }
    })
  }

  if (done) {
    return (
      <div className="mt-4 space-y-4">
        <StatusMessage state={status} />
        <p className="text-xs text-(--muted-2)">
          Column choices are saved, so a file with the same columns matches itself next time.
        </p>
        <div className="flex justify-end">
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-4 space-y-4">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Count label={`New ${copy.plural}`} value={check ? newCount : null} tone="good" />
        <Count
          label={entity === "keyword" ? "Already on your list, will update" : "Already on the board, skipped"}
          value={check ? existingCount : null}
        />
        {entity === "content" && (
          <Count label="New keywords to add" value={check ? check.newKeywords : null} />
        )}
        <Count label="Rows skipped" value={skipped} tone={skipped ? "warn" : undefined} />
      </ul>

      {(skipped > 0 || outcome.problems.length > 0) && (
        <ul className="space-y-1 rounded-lg border border-(--warn)/20 bg-(--warn)/5 px-3 py-2 text-xs text-(--warn-text)/90">
          {outcome.skippedEmpty > 0 && (
            <li>
              {outcome.skippedEmpty.toLocaleString("en")} row{outcome.skippedEmpty === 1 ? " has" : "s have"} no {keyField.label.toLowerCase()}, so {outcome.skippedEmpty === 1 ? "it is" : "they are"} skipped.
            </li>
          )}
          {outcome.skippedRepeat > 0 && (
            <li>
              {outcome.skippedRepeat.toLocaleString("en")} row{outcome.skippedRepeat === 1 ? " repeats" : "s repeat"} a {keyField.label.toLowerCase()} from higher up in the file{sheet.tabs.length > 1 ? " or an earlier tab" : ""}. Only the first one is used.
            </li>
          )}
          {outcome.problems.map((p) => (
            <li key={p.header}>
              <span className="font-medium">{p.header}</span>: {p.count.toLocaleString("en")} value{p.count === 1 ? "" : "s"} couldn&apos;t be read as {p.field.toLowerCase()} (for example, {p.message}). {p.count === 1 ? "It is" : "They are"} left empty.
            </li>
          ))}
        </ul>
      )}

      <div>
        <p className="mb-2 text-xs text-(--muted-2)">
          First {Math.min(6, outcome.rows.length)} of {outcome.rows.length.toLocaleString("en")} rows, as they will look in the app
        </p>
        <TableRoot className="rounded-lg border border-(--line)">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell className="w-20">Result</TableHeaderCell>
                {columns.map((c) => (
                  <TableHeaderCell key={c.header} className="whitespace-nowrap">
                    {columnLabel(c.header)}
                  </TableHeaderCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {outcome.rows.slice(0, 6).map((row) => {
                const isExisting = existing.has(String(row.values[keyField.key]).toLowerCase())
                return (
                  <TableRow key={row.line}>
                    <TableCell className="text-xs">
                      {!check ? (
                        <span className="text-(--muted-2)">…</span>
                      ) : isExisting ? (
                        <span className="text-(--fg-3)">{entity === "keyword" ? "Update" : "Skip"}</span>
                      ) : (
                        <span className="text-(--good-text)">New</span>
                      )}
                    </TableCell>
                    {columns.map((c) => (
                      <TableCell key={c.header} className="max-w-48 truncate text-sm" title={String(cell(row, c.header))}>
                        {cell(row, c.header) || <span className="text-(--line-strong)">-</span>}
                      </TableCell>
                    ))}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableRoot>
      </div>

      {entity === "keyword" && existingCount > 0 && (
        <p className="text-xs text-(--muted-2)">
          Keywords already on your list take the file&apos;s values. Empty cells leave what&apos;s saved alone.
        </p>
      )}

      <StatusMessage state={status} />

      <div className="flex items-center justify-end gap-2">
        <Button variant="secondary" onClick={onBack} disabled={pending}>Back</Button>
        <Button onClick={submit} isLoading={pending} disabled={!check || willWrite === 0}>
          {willWrite === 0
            ? "Nothing new to import"
            : `Import ${willWrite.toLocaleString("en")} ${willWrite === 1 ? copy.noun : copy.plural}`}
        </Button>
      </div>
    </div>
  )
}

function Count({
  label,
  value,
  tone,
}: {
  label: string
  value: number | null
  tone?: "good" | "warn"
}) {
  return (
    <li className="rounded-lg border border-(--line) bg-(--sunken) px-3 py-2">
      <span
        className={cx(
          "block text-lg font-semibold tabular-nums",
          tone === "good" && value ? "text-(--good-text)" : tone === "warn" ? "text-(--warn-text)" : "text-(--fg)",
        )}
      >
        {value === null ? "…" : value.toLocaleString("en")}
      </span>
      <span className="block text-xs leading-snug text-(--muted-2)">{label}</span>
    </li>
  )
}
