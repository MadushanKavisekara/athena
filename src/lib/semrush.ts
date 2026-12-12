import Papa from "papaparse"
import { parseDate, parseNumber } from "./importTargets"
import { httpUrlSchema } from "./webUrl"

/**
 * Reads a Semrush Organic Research "Positions" export. Ahrefs' "Organic
 * keywords" export uses different names for the same columns, so both work.
 */
export type PositionRow = {
  keyword: string
  position: number
  previousPosition: number | null
  volume: number | null
  difficulty: number | null
  url: string | null
  traffic: number | null
  intent: string | null
  date: string | null
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

const ALIASES: Record<keyof PositionRow, string[]> = {
  keyword: ["keyword", "keywords"],
  position: ["position", "current position", "pos"],
  previousPosition: ["previous position", "previous"],
  volume: ["search volume", "volume"],
  difficulty: ["keyword difficulty", "kd", "difficulty"],
  url: ["url", "current url"],
  traffic: ["traffic", "current organic traffic", "organic traffic"],
  intent: ["keyword intents", "intent", "intents"],
  date: ["timestamp", "date", "updated"],
}

export function parsePositionsCsv(
  text: string,
): { ok: true; rows: PositionRow[]; skipped: number } | { ok: false; error: string } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: true,
  })
  const headers = parsed.meta.fields ?? []
  if (headers.length > 100 || parsed.data.length > 5000) {
    return { ok: false, error: "Use at most 5,000 rows and 100 columns per file." }
  }
  const column = (key: keyof PositionRow) =>
    headers.find((h) => ALIASES[key].includes(norm(h)))

  const keywordCol = column("keyword")
  const positionCol = column("position")
  if (!keywordCol || !positionCol) {
    return {
      ok: false,
      error: "This file needs Keyword and Position columns. In Semrush, export Organic Research, Positions, as CSV.",
    }
  }
  const cols = Object.fromEntries(
    (Object.keys(ALIASES) as (keyof PositionRow)[]).map((k) => [k, column(k)]),
  ) as Record<keyof PositionRow, string | undefined>

  const text_ = (row: Record<string, string>, key: keyof PositionRow) => {
    const col = cols[key]
    const v = col ? row[col]?.trim() : ""
    return v ? v : null
  }

  // A keyword can appear once per ranking page. Keep its best position.
  const best = new Map<string, PositionRow>()
  let skipped = 0
  for (const row of parsed.data) {
    const keyword = text_(row, "keyword")
    const position = parseNumber(text_(row, "position"))
    const url = text_(row, "url")
    const rawDate = text_(row, "date")
    const date = parseDate(rawDate ?? undefined)
    if (!keyword || keyword.length > 250 || position == null || position <= 0 ||
        (url && !httpUrlSchema.max(500).safeParse(url).success) || (rawDate && !date)) {
      skipped++
      continue
    }
    const entry: PositionRow = {
      keyword,
      position,
      previousPosition: parseNumber(text_(row, "previousPosition")),
      volume: parseNumber(text_(row, "volume")),
      difficulty: parseNumber(text_(row, "difficulty")),
      url,
      traffic: parseNumber(text_(row, "traffic")),
      intent: text_(row, "intent"),
      date,
    }
    const key = keyword.toLowerCase()
    const prev = best.get(key)
    if (!prev || entry.position < prev.position) best.set(key, entry)
    else skipped++
  }

  if (best.size === 0) return { ok: false, error: "No rows with a keyword and a position." }
  return { ok: true, rows: [...best.values()], skipped }
}
