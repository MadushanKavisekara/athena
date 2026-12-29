import * as React from "react"
import { dropCopies } from "@/lib/pageCopies"

/**
 * A copy of Google and Bing search detail kept in the visitor's own browser
 * (IndexedDB), so a page opened again today shows it at once instead of
 * asking Google. Entries last until the end of the day (UTC): Google adds a
 * day's numbers once a day. Signing out clears every entry.
 *
 * Browser only. Where IndexedDB is missing or refused (some private
 * windows), everything simply loads from the server each time.
 */

const DB_NAME = "athena-cache"
const STORE = "detail"

type Entry = { key: string; day: string; value: unknown }

const today = () => new Date().toISOString().slice(0, 10)

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function read(key: string): Promise<unknown | undefined> {
  const db = await open()
  if (!db) return undefined
  return new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key)
    request.onsuccess = () => {
      const entry = request.result as Entry | undefined
      resolve(entry && entry.day === today() ? entry.value : undefined)
    }
    request.onerror = () => resolve(undefined)
  })
}

async function write(key: string, value: unknown) {
  const db = await open()
  if (!db) return
  await new Promise<void>((resolve) => {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE)
    const request = store.put({ key, day: today(), value } satisfies Entry)
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
  })
}

/** Removes every saved copy, of pages too. Called when someone signs out. */
export async function clearBrowserCache() {
  await dropCopies()
  const db = await open()
  if (!db) return
  await new Promise<void>((resolve) => {
    const request = db.transaction(STORE, "readwrite").objectStore(STORE).clear()
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
  })
}

/**
 * Loads `key` from today's browser copy, or with `load` (and keeps the
 * answer). `key` must name everything the answer depends on: the website,
 * the dates, the view.
 */
export function useBrowserCached<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = React.useState<{ key: string; data?: T; error?: boolean }>({ key })
  React.useEffect(() => {
    let live = true
    void (async () => {
      const saved = await read(key)
      if (!live) return
      if (saved !== undefined) return setState({ key, data: saved as T })
      try {
        const data = await load()
        if (!live) return
        setState({ key, data })
        await write(key, data)
      } catch {
        if (live) setState({ key, error: true })
      }
    })()
    return () => { live = false }
    // `key` names everything `load` depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const current = state.key === key ? state : { key }
  return { data: current.data, error: Boolean(current.error), loading: current.data === undefined && !current.error }
}
