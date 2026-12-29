/**
 * Spreadsheet import for target keywords and blogs. Everything here is pure so
 * the browser can match columns and preview rows, and the server action can
 * run the same rules again before it writes.
 */
import { parseDate, parseNumber } from "./importTargets"
import { httpUrlSchema } from "./webUrl"
import {
  CONTENT_KINDS,
  CONTENT_STATUSES,
  KEYWORD_INTENTS,
  KEYWORD_PRIORITIES,
  NOTES_MAX,
} from "./constants"

export type ImportEntity = "keyword" | "content"

export const MAX_IMPORT_ROWS = 5000

type Choice = { id: string; label: string; aliases: string[] }

export type BuiltInField = {
  key: string
  label: string
  required?: boolean
  kind: "text" | "number" | "url" | "date" | "choice"
  /** Column names this field picks up without asking. */
  aliases: string[]
  choices?: Choice[]
  min?: number
  max?: number
  maxLength?: number
}

export type CustomFieldRef = { id: string; label: string }

/** Where one spreadsheet column goes. */
export type ColumnTarget =
  | { type: "field"; key: string }
  | { type: "custom"; id: string }
  | { type: "new"; label: string }
  | { type: "skip" }

export type Mapping = Record<string, ColumnTarget>

const choice = (id: string, label: string, aliases: string[]): Choice => ({
  id,
  label,
  aliases: [id, label, ...aliases],
})

const PRIORITY_ALIASES: Record<string, string[]> = {
  high: ["h", "1", "p1", "p0", "urgent", "top", "high priority"],
  medium: ["med", "m", "2", "p2", "normal", "mid", "medium priority"],
  low: ["l", "3", "p3", "low priority"],
}
const INTENT_ALIASES: Record<string, string[]> = {
  informational: ["info", "i", "informative", "know"],
  commercial: ["c", "commercial investigation", "investigation", "comparison"],
  transactional: ["t", "transaction", "buy", "do"],
  navigational: ["n", "nav", "brand", "branded", "go"],
}
const STATUS_ALIASES: Record<string, string[]> = {
  planned: ["plan", "idea", "ideas", "backlog", "todo", "to do", "not started", "brief", "queued"],
  research: ["researching", "outline", "outlining", "briefing"],
  writing: ["write", "draft", "drafting", "in progress", "wip", "writing in progress"],
  review: ["in review", "editing", "edit", "proofreading", "ready for review", "approval", "scheduled"],
  published: ["publish", "live", "done", "complete", "completed", "posted"],
}
const KIND_ALIASES: Record<string, string[]> = {
  new: ["new", "new post", "new blog", "net new", "create"],
  refresh: ["update", "updated", "rewrite", "refresh existing", "existing", "optimise", "optimize"],
}

const KEYWORD_FIELDS: BuiltInField[] = [
  {
    key: "keyword",
    label: "Keyword",
    required: true,
    kind: "text",
    maxLength: 250,
    aliases: ["keyword", "keywords", "query", "search term", "search query", "target keyword", "term", "phrase"],
  },
  {
    key: "priority",
    label: "Priority",
    kind: "choice",
    aliases: ["priority", "prio", "importance", "pri"],
    choices: KEYWORD_PRIORITIES.map((p) => choice(p.id, p.label, PRIORITY_ALIASES[p.id] ?? [])),
  },
  {
    key: "intent",
    label: "Search intent",
    kind: "choice",
    aliases: ["intent", "intents", "search intent", "keyword intent", "keyword intents", "keyword type", "intent type"],
    choices: KEYWORD_INTENTS.map((i) => choice(i.id, i.label, INTENT_ALIASES[i.id] ?? [])),
  },
  {
    key: "cluster",
    label: "Topic",
    kind: "text",
    maxLength: 120,
    aliases: ["topic", "cluster", "topic cluster", "group", "keyword group", "category", "theme", "parent topic", "pillar", "tab name", "tab", "sheet", "sheet name"],
  },
  {
    key: "volume",
    label: "Monthly searches",
    kind: "number",
    min: 0,
    aliases: ["volume", "search volume", "monthly searches", "sv", "searches", "avg monthly searches", "msv", "search vol", "vol"],
  },
  {
    key: "difficulty",
    label: "Difficulty",
    kind: "number",
    min: 0,
    max: 100,
    aliases: ["kd", "difficulty", "keyword difficulty", "kd %", "kd%", "seo difficulty"],
  },
  {
    key: "targetUrl",
    label: "Existing page",
    kind: "url",
    aliases: ["url", "target url", "page", "landing page", "current url", "existing page", "target page", "ranking url"],
  },
  {
    key: "notes",
    label: "Notes",
    kind: "text",
    maxLength: 1000,
    aliases: ["notes", "note", "comments", "comment", "description"],
  },
]

const CONTENT_FIELDS: BuiltInField[] = [
  {
    key: "title",
    label: "Blog title",
    required: true,
    kind: "text",
    maxLength: 200,
    aliases: ["title", "blog title", "post title", "article title", "headline", "name", "working title", "blog", "article"],
  },
  {
    key: "targetKeyword",
    label: "Target keyword",
    kind: "text",
    maxLength: 200,
    aliases: ["keyword", "target keyword", "focus keyword", "primary keyword", "main keyword", "keywords"],
  },
  {
    key: "status",
    label: "Stage",
    kind: "choice",
    aliases: ["stage", "status", "state", "progress", "column"],
    choices: CONTENT_STATUSES.map((s) => choice(s.id, s.label, STATUS_ALIASES[s.id] ?? [])),
  },
  {
    key: "kind",
    label: "Type",
    kind: "choice",
    aliases: ["type", "kind", "content type", "new or refresh", "post type"],
    choices: CONTENT_KINDS.map((k) => choice(k.id, k.label, KIND_ALIASES[k.id] ?? [])),
  },
  {
    key: "plannedPublishDate",
    label: "Due date",
    kind: "date",
    aliases: ["due date", "due", "deadline", "planned date", "publish date", "planned publish date", "target date", "go live date"],
  },
  {
    key: "publishedAt",
    label: "Published date",
    kind: "date",
    aliases: ["published", "published date", "published on", "date published", "live date"],
  },
  {
    key: "targetUrl",
    label: "Page URL",
    kind: "url",
    aliases: ["url", "page url", "link", "page", "blog url", "post url", "live url"],
  },
  {
    key: "notes",
    label: "Notes",
    kind: "text",
    maxLength: NOTES_MAX,
    aliases: ["notes", "note", "comments", "comment", "brief", "brief link"],
  },
  {
    key: "blockedReason",
    label: "Blocked by",
    kind: "text",
    maxLength: 300,
    aliases: ["blocked", "blocked by", "blocker", "waiting on", "blocked reason"],
  },
]

export const IMPORT_FIELDS: Record<ImportEntity, BuiltInField[]> = {
  keyword: KEYWORD_FIELDS,
  content: CONTENT_FIELDS,
}

export const ENTITY_COPY: Record<
  ImportEntity,
  { noun: string; plural: string; keyLabel: string; templateName: string }
> = {
  keyword: { noun: "keyword", plural: "keywords", keyLabel: "Keyword", templateName: "keywords-template.csv" },
  content: { noun: "blog", plural: "blogs", keyLabel: "Blog title", templateName: "blogs-template.csv" },
}

/** Blank template with two example rows, one column per built-in field. */
export function templateCsv(entity: ImportEntity) {
  const rows: Record<ImportEntity, string[][]> = {
    keyword: [
      ["Keyword", "Priority", "Search intent", "Topic", "Monthly searches", "Difficulty", "Existing page", "Notes"],
      ["design subscription", "High", "Commercial", "Design services", "1900", "34", "", "Compare top 5 providers"],
      ["how to brief a designer", "Medium", "Informational", "Working with designers", "320", "12", "", ""],
    ],
    content: [
      ["Blog title", "Target keyword", "Stage", "Type", "Due date", "Published date", "Page URL", "Notes"],
      ["What is a design subscription?", "design subscription", "Writing", "New article", "2026-11-15", "", "", "Outline approved"],
      ["How to brief a designer", "how to brief a designer", "Published", "Refresh", "", "2026-09-02", "https://example.com/blog/brief-a-designer", ""],
    ],
  }
  return rows[entity]
    .map((row) => row.map((cell) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(","))
    .join("\n")
}

/* ------------------------------------------------------------------ */
/* Matching columns                                                    */
/* ------------------------------------------------------------------ */

export const normaliseHeader = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[_\-./()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

export function targetToString(target: ColumnTarget): string {
  if (target.type === "field") return target.key
  if (target.type === "custom") return `custom:${target.id}`
  if (target.type === "new") return `new:${target.label}`
  return "skip"
}

export function targetFromString(value: string): ColumnTarget | null {
  if (value === "skip") return { type: "skip" }
  if (value.startsWith("custom:")) return { type: "custom", id: value.slice(7) }
  if (value.startsWith("new:")) return { type: "new", label: value.slice(4) }
  return value ? { type: "field", key: value } : null
}

export type ColumnMatch = {
  header: string
  target: ColumnTarget | null
  /** How the target was found: remembered from last time, or by name. */
  via: "memory" | "name" | null
}

/**
 * Suggests a target for every column. A column remembered from an earlier
 * import wins, then a built-in field whose aliases match, then one of the
 * workspace's own fields with the same name. Each field is used once.
 */
export function matchColumns(
  entity: ImportEntity,
  headers: string[],
  customFields: CustomFieldRef[],
  memory: Record<string, string>,
): ColumnMatch[] {
  const fields = IMPORT_FIELDS[entity]
  const customIds = new Set(customFields.map((f) => f.id))
  const used = new Set<string>()
  const matches: ColumnMatch[] = headers.map((header) => ({ header, target: null, via: null }))

  const claim = (match: ColumnMatch, target: ColumnTarget, via: ColumnMatch["via"]) => {
    const key = targetToString(target)
    if (target.type !== "skip" && used.has(key)) return false
    if (target.type !== "skip") used.add(key)
    match.target = target
    match.via = via
    return true
  }

  for (const match of matches) {
    const remembered = memory[normaliseHeader(match.header)]
    if (!remembered) continue
    const target = targetFromString(remembered)
    if (!target || target.type === "new") continue
    if (target.type === "field" && !fields.some((f) => f.key === target.key)) continue
    if (target.type === "custom" && !customIds.has(target.id)) continue
    claim(match, target, "memory")
  }

  for (const match of matches) {
    if (match.target) continue
    const n = normaliseHeader(match.header)
    const field = fields.find(
      (f) => !used.has(f.key) && f.aliases.some((a) => normaliseHeader(a) === n),
    )
    if (field) {
      claim(match, { type: "field", key: field.key }, "name")
      continue
    }
    const custom = customFields.find((f) => normaliseHeader(f.label) === n)
    if (custom) claim(match, { type: "custom", id: custom.id }, "name")
  }

  return matches
}

/* ------------------------------------------------------------------ */
/* Reading values                                                      */
/* ------------------------------------------------------------------ */

const looseKey = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

type ValueResult = { value: string | number | null } | { error: string }

/** Turns one cell into the value the app stores. Empty cells give null. */
export function readValue(field: BuiltInField, raw: string): ValueResult {
  const text = raw.trim()
  if (text === "") return { value: null }
  // Exports write "n/a" or a dash for "no data"; that's an empty cell.
  if (field.kind !== "text" && /^(n\/?a|-|–|none|null)$/i.test(text)) return { value: null }

  switch (field.kind) {
    case "text": {
      const clean = text.replace(/\s+/g, " ")
      return { value: field.maxLength ? clean.slice(0, field.maxLength) : clean }
    }
    case "number": {
      const n = parseNumber(text) ?? readLooseNumber(text)
      if (n === null) return { error: `"${text}" is not a number` }
      const rounded = Math.round(n)
      if (field.min !== undefined && rounded < field.min) return { error: `${text} is below ${field.min}` }
      if (field.max !== undefined && rounded > field.max) return { error: `${text} is above ${field.max}` }
      return { value: rounded }
    }
    case "url": {
      const candidate = /^https?:\/\//i.test(text) ? text : `https://${text}`
      try {
        const url = new URL(candidate)
        if (!httpUrlSchema.safeParse(candidate).success) throw new Error("unsafe address")
        if (!url.hostname.includes(".")) throw new Error("no host")
        return { value: url.toString().slice(0, 500) }
      } catch {
        return { error: `"${text}" is not a web address` }
      }
    }
    case "date": {
      const date = parseDate(text)
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: `"${text}" is not a date` }
      return { value: date }
    }
    case "choice": {
      // Tools like Semrush list several intents in one cell; the first leads.
      const parts = text.split(/[,;|/]/).map(looseKey).filter(Boolean)
      for (const part of parts) {
        const found = field.choices?.find((c) => c.aliases.some((a) => looseKey(a) === part))
        if (found) return { value: found.id }
      }
      return { error: `"${text}" is not one of ${field.choices?.map((c) => c.label).join(", ")}` }
    }
  }
}

export type ParsedRow = {
  /** 1-based row number as the user sees it in the spreadsheet (header is row 1). */
  line: number
  values: Record<string, string | number | null>
  custom: Record<string, string>
}

export type RowProblem = { header: string; field: string; message: string; count: number; example: string }

export type ParseOutcome = {
  rows: ParsedRow[]
  /** Rows missing the required field, or repeating one earlier in the file. */
  skippedEmpty: number
  skippedRepeat: number
  /** Cells that couldn't be read and were left empty, grouped by column. */
  problems: RowProblem[]
}

/**
 * Applies a mapping to the raw rows. `customKey` turns a column target into
 * the key the value is stored under (a field id, or the column name for a
 * field that doesn't exist yet).
 */
export function parseRows(
  entity: ImportEntity,
  rows: Record<string, string>[],
  mapping: Mapping,
  customKey: (header: string, target: ColumnTarget) => string | null,
): ParseOutcome {
  const fields = IMPORT_FIELDS[entity]
  const keyField = fields.find((f) => f.required)!
  const out: ParsedRow[] = []
  const seen = new Set<string>()
  const problems = new Map<string, RowProblem>()
  let skippedEmpty = 0
  let skippedRepeat = 0

  rows.forEach((row, index) => {
    const values: ParsedRow["values"] = {}
    const custom: ParsedRow["custom"] = {}
    for (const [header, target] of Object.entries(mapping)) {
      const raw = String(row[header] ?? "")
      if (target.type === "field") {
        const field = fields.find((f) => f.key === target.key)
        if (!field) continue
        const result = readValue(field, raw)
        if ("error" in result) {
          const existing = problems.get(header)
          if (existing) existing.count++
          else problems.set(header, { header, field: field.label, message: result.error, count: 1, example: raw.trim() })
          values[field.key] = null
        } else {
          values[field.key] = result.value
        }
      } else if (target.type !== "skip") {
        const key = customKey(header, target)
        const text = raw.trim().replace(/\s+/g, " ").slice(0, 1000)
        if (key && text) custom[key] = text
      }
    }

    const key = values[keyField.key]
    if (typeof key !== "string" || key === "") {
      skippedEmpty++
      return
    }
    const dedupe = key.toLowerCase()
    if (seen.has(dedupe)) {
      skippedRepeat++
      return
    }
    seen.add(dedupe)
    out.push({ line: index + 2, values, custom })
  })

  return { rows: out, skippedEmpty, skippedRepeat, problems: [...problems.values()] }
}

/**
 * Numbers as people type them in planning sheets: "1.6K", "2.3M", or with a
 * coloured marker in front ("🟢 18%"). Takes the first number in the cell.
 */
export function readLooseNumber(text: string): number | null {
  const match = text.replace(/,/g, "").match(/(-?\d*\.?\d+)\.?\s*([kmb](?![a-z]))?/i)
  if (!match) return null
  const base = Number(match[1])
  if (!Number.isFinite(base)) return null
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[match[2]?.toLowerCase() as "k" | "m" | "b"] ?? 1
  return base * scale
}

/** Cell values from a spreadsheet library, as plain text. */
export function cellToText(value: unknown): string {
  if (value === null || value === undefined) return ""
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10)
  }
  return String(value)
}

/**
 * Turns a grid (first row is headers) into row objects. Blank and repeated
 * header names get a column letter so no column is lost.
 */
export function gridToRows(grid: unknown[][]): { headers: string[]; rows: Record<string, string>[] } {
  const firstRow = grid.findIndex((r) => r.some((c) => cellToText(c).trim() !== ""))
  if (firstRow === -1) return { headers: [], rows: [] }
  const rawHeaders = grid[firstRow].map((c) => cellToText(c).trim())
  const headers: string[] = []
  rawHeaders.forEach((h, i) => {
    let name = h || `Column ${columnLetter(i)}`
    if (headers.includes(name)) name = `${name} (${columnLetter(i)})`
    headers.push(name)
  })
  const rows = grid
    .slice(firstRow + 1)
    .filter((r) => r.some((c) => cellToText(c).trim() !== ""))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, cellToText(r[i])])))
  return { headers, rows }
}

function columnLetter(index: number) {
  let n = index + 1
  let s = ""
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

/**
 * Applies custom field inputs from an edit form to the saved values. A
 * cleared input removes the value; ids not in `allowed` are ignored.
 */
export function mergeCustomFormValues(
  formData: FormData,
  saved: Record<string, string> | null | undefined,
  allowed: Set<string>,
) {
  const next = { ...(saved ?? {}) }
  for (const [name, raw] of formData.entries()) {
    if (!name.startsWith("custom:") || typeof raw !== "string") continue
    const id = name.slice(7)
    if (!allowed.has(id)) continue
    const value = raw.trim().replace(/\s+/g, " ").slice(0, 1000)
    if (value) next[id] = value
    else delete next[id]
  }
  return next
}

/** The extra column that carries each row's tab name in a multi-tab import. */
export const TAB_COLUMN = "Tab name"

export type SheetTable = { name: string; headers: string[]; rows: Record<string, string>[] }

/**
 * Stacks several tabs into one table. Columns are the union of every tab's
 * columns in first-seen order, led by the tab name, so tabs with slightly
 * different layouts still line up by column name.
 */
export function combineSheets(sheets: SheetTable[]): { headers: string[]; rows: Record<string, string>[] } {
  const headers: string[] = [TAB_COLUMN]
  for (const sheet of sheets) {
    for (const h of sheet.headers) if (!headers.includes(h)) headers.push(h)
  }
  const rows = sheets.flatMap((sheet) =>
    sheet.rows.map((row) => ({ ...row, [TAB_COLUMN]: sheet.name })),
  )
  return { headers, rows }
}
