import Papa from "papaparse"

/**
 * Reads the CSV that Bing Webmaster Tools exports from its AI Performance
 * report. Bing has three views (by cited page, by grounding query, over time)
 * and each exports different columns, so columns are matched by name rather
 * than position.
 */
export type BingAiRow = {
  url: string | null
  query: string | null
  date: string | null
  citations: number
  totalCitations: number | null
  intent: string | null
  topic: string | null
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z]+/g, " ").trim()

const ALIASES = {
  url: ["url", "cited url", "cited page", "page", "page url", "cited pages url"],
  query: ["grounding query", "grounding queries", "query", "queries"],
  date: ["date", "day"],
  citations: ["citations", "citation count", "citation"],
  total: ["total citations"],
  intent: ["intent"],
  topic: ["topic"],
} as const

type Column = keyof typeof ALIASES

export type BingAiMode = "page" | "query" | "daily"

export function parseBingAiCsv(
  text: string,
): { ok: true; mode: BingAiMode; rows: BingAiRow[] } | { ok: false; error: string } {
  const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: true })
  const lines = parsed.data

  // Some exports put a title line above the header, so look for it.
  const headerIndex = lines.findIndex((cells) =>
    cells.some((c) => ["citations", "total citations"].includes(norm(c))),
  )
  if (headerIndex === -1) {
    return {
      ok: false,
      error: "This file has no Citations column. Export it from Bing Webmaster Tools, AI Performance, as CSV.",
    }
  }

  const header = lines[headerIndex].map(norm)
  const col = Object.fromEntries(
    (Object.keys(ALIASES) as Column[]).map((key) => [
      key,
      header.findIndex((h) => (ALIASES[key] as readonly string[]).includes(h)),
    ]),
  ) as Record<Column, number>

  if (col.url === -1 && col.query === -1 && col.date === -1) {
    return {
      ok: false,
      error: "This file has citations but no pages, searches or dates to attach them to.",
    }
  }

  // The first column names the view: "URL, Total Citations, Grounding Query"
  // is the by-page export, and its total belongs to the page, not the query.
  const mode: BingAiMode =
    col.url !== -1 && (col.query === -1 || col.url < col.query)
      ? "page"
      : col.query !== -1
        ? "query"
        : "daily"

  const cell = (cells: string[], key: Column) => {
    const i = col[key]
    const v = i === -1 ? "" : (cells[i] ?? "").trim()
    return v === "" ? null : v
  }
  const number = (v: string | null) => {
    if (v == null) return null
    const n = Number(v.replace(/[,%\s]/g, ""))
    return Number.isFinite(n) ? n : null
  }

  const rows: BingAiRow[] = []
  for (const cells of lines.slice(headerIndex + 1)) {
    const total = number(cell(cells, "total"))
    const citations = number(cell(cells, "citations")) ?? total
    if (citations == null) continue
    rows.push({
      url: cell(cells, "url"),
      query: cell(cells, "query"),
      date: toIsoDate(cell(cells, "date")),
      citations,
      totalCitations: col.citations === -1 ? null : total,
      intent: cell(cells, "intent"),
      topic: cell(cells, "topic"),
    })
  }

  if (rows.length === 0) return { ok: false, error: "The file has a header but no rows." }
  return { ok: true, mode, rows }
}

function toIsoDate(value: string | null) {
  if (!value) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10)
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

export type BingAiSummary = {
  total: number
  pages: { key: string; citations: number }[]
  queries: { key: string; citations: number; intent: string | null }[]
  daily: { date: string; citations: number }[]
}

/**
 * The exported view's own item (a page, or a query) uses Bing's total when the
 * export carries one, since the rows under it are a sample and don't always
 * add up to it. The other dimension is summed from the rows.
 */
export function summarizeBingAi(mode: BingAiMode, rows: BingAiRow[]): BingAiSummary {
  const tally = (pick: (r: BingAiRow) => string | null, useTotals: boolean) => {
    const sums = new Map<string, number>()
    const totals = new Map<string, number>()
    for (const r of rows) {
      const key = pick(r)
      if (!key) continue
      sums.set(key, (sums.get(key) ?? 0) + r.citations)
      if (useTotals && r.totalCitations != null) {
        totals.set(key, Math.max(totals.get(key) ?? 0, r.totalCitations))
      }
    }
    return [...sums.keys()]
      .map((key) => ({ key, citations: totals.get(key) ?? sums.get(key) ?? 0 }))
      .sort((a, b) => b.citations - a.citations)
  }

  const pages = tally((r) => r.url, mode === "page")
  const intentByQuery = new Map(rows.filter((r) => r.query).map((r) => [r.query!, r.intent]))
  const queries = tally((r) => r.query, mode === "query").map((q) => ({
    ...q,
    intent: intentByQuery.get(q.key) ?? null,
  }))
  const byDate = new Map<string, number>()
  for (const r of rows) {
    if (r.date) byDate.set(r.date, (byDate.get(r.date) ?? 0) + r.citations)
  }
  const daily = [...byDate]
    .map(([date, citations]) => ({ date, citations }))
    .sort((a, b) => a.date.localeCompare(b.date))

  const sum = (list: { citations: number }[]) => list.reduce((a, b) => a + b.citations, 0)
  const total = mode === "page" ? sum(pages) : mode === "query" ? sum(queries) : sum(daily)
  return { total, pages, queries, daily }
}
