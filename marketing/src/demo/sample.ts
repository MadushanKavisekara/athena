// Sample data for the product window: what the app's own pages loaded for
// Brightpath, the demo website. scripts/export-site-sample.mjs writes it.
import shellJson from "./sample/shell.json"

/** Turns the tagged JSON back into Dates, Maps and Sets. */
function unpack(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unpack)
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    if (typeof record.$date === "string") return new Date(record.$date)
    if (Array.isArray(record.$map)) return new Map((record.$map as [unknown, unknown][]).map(([k, v]) => [unpack(k), unpack(v)]))
    if (Array.isArray(record.$set)) return new Set((record.$set as unknown[]).map(unpack))
    return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, unpack(v)]))
  }
  return value
}

/** Same naming as the export script: "/ai-search?range=7d" is ai-search-range-7d. */
export function sampleName(href: string) {
  return href.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "overview"
}

const files = import.meta.glob<{ default: unknown }>(["./sample/*.json", "!./sample/shell.json"])
const cache = new Map<string, unknown>()

export function hasSample(href: string) {
  return `./sample/${sampleName(href)}.json` in files
}

/** One page's data, fetched the first time it's needed. */
export async function loadSample<T>(href: string): Promise<T> {
  const name = sampleName(href)
  if (!cache.has(name)) {
    const load = files[`./sample/${name}.json`]
    if (!load) throw new Error(`No sample data for ${href}`)
    cache.set(name, unpack((await load()).default))
  }
  return cache.get(name) as T
}

export const shell = unpack(shellJson) as {
  workspace: never
  all: never[]
  hidden: string[]
  groups: { id: string; section: string; items: { name: string; href: string }[] }[]
  notices: never[]
  user: never
}
