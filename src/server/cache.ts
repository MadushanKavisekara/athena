/**
 * A short-lived cache for slow lookups (Google reports), kept in the server's
 * memory. On Cloudflare each server copy keeps its own, so entries simply
 * expire after their time limit; a save clears them on the copy that made it.
 */
type Entry = { expires: number; value: Promise<unknown>; tags: string[] }

const entries = new Map<string, Entry>()
const MAX_ENTRIES = 200

export function cached<Args extends unknown[], Result>(
  fn: (...args: Args) => Promise<Result>,
  keyParts: string[],
  options: { revalidate: number; tags?: string[] },
): (...args: Args) => Promise<Result> {
  return (...args: Args) => {
    const key = JSON.stringify([keyParts, args])
    const now = Date.now()
    const hit = entries.get(key)
    if (hit && hit.expires > now) return hit.value as Promise<Result>
    const value = fn(...args)
    entries.set(key, { expires: now + options.revalidate * 1000, value, tags: options.tags ?? [] })
    value.catch(() => entries.delete(key))
    if (entries.size > MAX_ENTRIES) {
      for (const [stale, entry] of entries) {
        if (entry.expires <= now || entries.size > MAX_ENTRIES) entries.delete(stale)
        if (entries.size <= MAX_ENTRIES) break
      }
    }
    return value
  }
}

/** Drops every entry saved under this tag. */
export function invalidateTag(tag: string) {
  for (const [key, entry] of entries) if (entry.tags.includes(tag)) entries.delete(key)
}
