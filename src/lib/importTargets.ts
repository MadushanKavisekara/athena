/**
 * Column mappings for the CSV importer. Aliases cover the header names Ahrefs
 * and Semrush actually emit, so a straight export usually maps itself and the
 * user only has to fix what's ambiguous.
 */
export type ImportField = {
  key: string
  label: string
  required?: boolean
  type: "string" | "number" | "date" | "url"
  aliases: string[]
  help?: string
}

export type ImportTarget = {
  id: string
  label: string
  description: string
  fields: ImportField[]
}

export const IMPORT_TARGETS: ImportTarget[] = [
  {
    id: "rankings",
    label: "Keyword positions",
    description:
      "Ahrefs 'Organic keywords' or Semrush 'Organic Positions' export. Creates keywords it hasn't seen and records a position for the date.",
    fields: [
      {
        key: "keyword",
        label: "Keyword",
        required: true,
        type: "string",
        aliases: ["keyword", "query", "search term", "keywords"],
      },
      {
        key: "position",
        label: "Position",
        required: true,
        type: "number",
        aliases: ["position", "current position", "rank", "pos", "current_position"],
      },
      {
        key: "date",
        label: "Date",
        type: "date",
        aliases: ["date", "updated", "last updated", "checked"],
        help: "Optional. Defaults to the date you pick below.",
      },
      {
        key: "url",
        label: "Ranking URL",
        type: "url",
        aliases: ["url", "current url", "landing page", "page"],
      },
      {
        key: "volume",
        label: "Search volume",
        type: "number",
        aliases: ["volume", "search volume", "monthly searches", "sv"],
      },
      {
        key: "difficulty",
        label: "Difficulty",
        type: "number",
        aliases: ["kd", "difficulty", "keyword difficulty"],
      },
    ],
  },
  {
    id: "backlinks",
    label: "Backlink snapshot",
    description:
      "A row per date with referring domains and total backlinks. Weekly is plenty.",
    fields: [
      {
        key: "date",
        label: "Date",
        required: true,
        type: "date",
        aliases: ["date", "day", "snapshot date"],
      },
      {
        key: "referringDomains",
        label: "Referring domains",
        required: true,
        type: "number",
        aliases: ["referring domains", "ref domains", "domains", "referring_domains"],
      },
      {
        key: "totalBacklinks",
        label: "Total backlinks",
        type: "number",
        aliases: ["backlinks", "total backlinks", "links"],
      },
      {
        key: "domainRating",
        label: "Domain rating / authority",
        type: "number",
        aliases: ["dr", "domain rating", "authority score", "da", "domain authority"],
      },
      {
        key: "newDomains",
        label: "New domains",
        type: "number",
        aliases: ["new", "new domains", "gained"],
      },
      {
        key: "lostDomains",
        label: "Lost domains",
        type: "number",
        aliases: ["lost", "lost domains"],
      },
    ],
  },
  {
    id: "metrics",
    label: "Daily metrics",
    description:
      "A date column plus one column per metric. Use this for any platform without an API. The numbers land on the same charts as synced data.",
    fields: [
      {
        key: "date",
        label: "Date",
        required: true,
        type: "date",
        aliases: ["date", "day"],
      },
      {
        key: "clicks",
        label: "Clicks",
        type: "number",
        aliases: ["clicks", "url clicks"],
      },
      {
        key: "impressions",
        label: "Impressions",
        type: "number",
        aliases: ["impressions", "impr", "url impressions"],
      },
      {
        key: "ctr",
        label: "CTR",
        type: "number",
        aliases: ["ctr", "click through rate", "site ctr"],
      },
      {
        key: "position",
        label: "Average position",
        type: "number",
        aliases: ["position", "average position", "avg position", "site position"],
      },
      {
        key: "sessions",
        label: "Sessions",
        type: "number",
        aliases: ["sessions", "visits", "organic sessions"],
      },
      {
        key: "conversions",
        label: "Conversions",
        type: "number",
        aliases: ["conversions", "goal completions", "key events"],
      },
    ],
  },
]

export const TARGET_BY_ID = Object.fromEntries(
  IMPORT_TARGETS.map((t) => [t.id, t]),
) as Record<string, ImportTarget>

const normalise = (s: string) =>
  s.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")

/** Best-effort auto-mapping from CSV headers to a target's fields. */
export function autoMap(
  target: ImportTarget,
  headers: string[],
): Record<string, string> {
  const mapping: Record<string, string> = {}
  const used = new Set<string>()

  for (const field of target.fields) {
    const match = headers.find((h) => {
      if (used.has(h)) return false
      const n = normalise(h)
      return field.aliases.some((a) => n === normalise(a))
    })
    if (match) {
      mapping[field.key] = match
      used.add(match)
    }
  }
  return mapping
}

/**
 * Tolerant number parsing: exports carry thousands separators, percent signs,
 * currency symbols and the occasional "n/a".
 */
export function parseNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null
  if (typeof raw !== "string") return null
  const cleaned = raw.replace(/[,\s$£€]/g, "").replace(/%$/, "")
  if (cleaned === "" || /^(n\/?a|-|–)$/i.test(cleaned)) return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : null
}

/** Accepts YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY and ISO timestamps. */
export function parseDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const s = raw.trim()
  const valid = (date: string) => {
    const parsed = new Date(`${date}T00:00:00Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    if (!/^\d{4}-\d{2}-\d{2}(?:$|[T\s])/.test(s) || Number.isNaN(new Date(s).getTime())) return null
    return valid(s.slice(0, 10))
  }

  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (slash) {
    const [, a, b, y] = slash
    // Day-first when the first number can't be a month.
    const [month, day] = Number(a) > 12 ? [b, a] : [a, b]
    return valid(`${y}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`)
  }

  const parsed = new Date(s)
  return Number.isNaN(parsed.getTime())
    ? null
    : parsed.toISOString().slice(0, 10)
}
