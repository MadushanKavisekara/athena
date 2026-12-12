import { addDays, isAfter, parseISO } from "date-fns"
import { toISO, type DateRange } from "@/lib/dates"

export function splitRange(range: DateRange, days: number) {
  const result: DateRange[] = []
  const end = parseISO(range.to)
  let cursor = parseISO(range.from)

  while (!isAfter(cursor, end)) {
    const candidate = addDays(cursor, days - 1)
    const chunkEnd = isAfter(candidate, end) ? end : candidate
    result.push({ from: toISO(cursor), to: toISO(chunkEnd) })
    cursor = addDays(chunkEnd, 1)
  }
  return result
}

export function compactGoogleDate(value: string) {
  if (!/^\d{8}$/.test(value)) throw new Error(`Invalid Google date: ${value}`)
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
}
