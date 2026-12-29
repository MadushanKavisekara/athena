import { BUILD } from "@/lib/build"
import { activeRouter } from "@/lib/router/active"

/**
 * The browser's own copies of pages, so opening Athena or moving between
 * pages shows something at once instead of waiting for the server.
 *
 * Two kinds, both in the browser's Cache Storage:
 *
 * - Data: what a page's loader got from its server function. fetchPageData()
 *   answers from the copy, asks the server in the background, and reloads the
 *   page's data if the answer changed.
 * - Pages: the HTML of an address, which public/sw.js answers with when
 *   someone opens it. This file keeps those up to date.
 *
 * Copies hold what this person already saw, for a few days at most. Any save
 * removes them all, and so do signing out, the sign-in page and a change of
 * account. Only answers the server marks (X-Athena-Copy, see
 * src/server/gate.ts) are kept. Where Cache Storage is missing or refused,
 * everything simply loads from the server.
 */

// public/sw.js uses the same names.
const DATA = "athena-data-v1"
const PAGES = "athena-pages-v1"
const ASSETS = "athena-assets-v2"
const MARK = "X-Athena-Copy"
const STORED = "X-Athena-Stored"

const DAY = 24 * 60 * 60 * 1000
const MAX_AGE = 3 * DAY
/** A copy this new isn't checked again. */
const SETTLED = 15_000
/** A page's HTML copy is renewed when it is older than this. */
const RENEW_PAGE = 60 * 60 * 1000

const enabled = () => import.meta.env?.PROD === true && typeof window !== "undefined" && "caches" in window

/**
 * When the page on screen was kept, if it opened from a copy. Data kept well
 * before that isn't used, so numbers never step back to older ones.
 */
let openedFrom = 0
const MARGIN = 10 * 60 * 1000

/** Goes up whenever copies are dropped, so an answer from before is never kept. */
let generation = 0

async function open(name: string) {
  try { return await caches.open(name) } catch { return null }
}

const storedAt = (copy: Response) => Number(copy.headers.get(STORED)) || 0
/** Kept by this build of the app, and not too long ago. */
const usable = (copy: Response | undefined): copy is Response =>
  !!copy && Date.now() - storedAt(copy) < MAX_AGE && copy.headers.get(MARK)?.split(".")[0] === BUILD

/** The same answer, with the time it was kept. */
function stamped(body: string, response: Response) {
  const headers = new Headers(response.headers)
  headers.set(STORED, String(Date.now()))
  return new Response(body, { status: 200, headers })
}

/** Each website's data is kept apart, so switching back to one is instant too. */
function dataKey(url: string) {
  const website = document.cookie.match(/(?:^|; )active_workspace=([^;]*)/)?.[1] ?? ""
  const key = new URL(url, window.location.href)
  key.searchParams.set("__website", website)
  return key.href
}

let reloading: ReturnType<typeof setTimeout> | undefined
/** Something on a page changed since its copy: load the new data, now in the copies. */
function showChanges() {
  clearTimeout(reloading)
  reloading = setTimeout(() => { void activeRouter()?.invalidate() }, 80)
}

/** Asks the server and keeps the answer. `before` is the copy already shown. */
async function askServer(url: string, init: RequestInit | undefined, key: string, before?: { body: string; mark: string | null }) {
  const started = generation
  const response = await fetch(url, init)
  const mark = response.headers.get(MARK)
  if (!response.ok || !mark) {
    // Signed out, no longer shared, or gone: the copy goes too.
    if (before && started === generation) {
      await (await open(DATA))?.delete(key)
      showChanges()
    }
    return response
  }
  const body = await response.text()
  if (started === generation) {
    await (await open(DATA))?.put(key, stamped(body, response)).catch(() => {})
    // Dropped while it was being written: take it out again.
    if (started !== generation) await (await open(DATA))?.delete(key)
    else if (before && (before.body !== body || before.mark !== mark)) showChanges()
  }
  return new Response(body, { status: response.status, headers: response.headers })
}

/**
 * How every server function is called from the browser (see src/start.ts).
 * Saves go straight to the server. A page's data comes from its copy when
 * there is one.
 */
export async function fetchPageData(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!enabled() || (init?.method ?? "GET") !== "GET") return fetch(input, init)
  const url = input instanceof Request ? input.url : String(input)
  const key = dataKey(url)
  const copy = await (await open(DATA))?.match(key).catch(() => undefined)
  if (!usable(copy)) return askServer(url, init, key)
  if (storedAt(copy) < openedFrom - MARGIN) return askServer(url, init, key)
  const body = await copy.text()
  if (Date.now() - storedAt(copy) > SETTLED) {
    // Not tied to the page's own request: moving on shouldn't stop the check.
    askServer(url, { ...init, signal: undefined }, key, { body, mark: copy.headers.get(MARK) }).catch(() => {})
  }
  return new Response(body, { status: 200, headers: copy.headers })
}

/** Removes every copy: something was saved, or someone else may be signing in. */
export async function dropCopies() {
  generation++
  if (!enabled()) return
  await Promise.all([DATA, PAGES].map((name) => caches.delete(name).catch(() => false)))
}

/** Removes the HTML copies only, which show the website that was open. */
export async function dropPages() {
  generation++
  if (enabled()) await caches.delete(PAGES).catch(() => false)
}

/** Keeps the HTML of an address, with the files it needs, for the next time it is opened. */
async function keepPage(address: string) {
  if (!enabled() || document.hidden || !navigator.serviceWorker?.controller) return
  const pages = await open(PAGES)
  const url = new URL(address, window.location.href)
  url.hash = ""
  const copy = await pages?.match(url.href).catch(() => undefined)
  if (!pages || (usable(copy) && Date.now() - storedAt(copy) < RENEW_PAGE)) return
  const started = generation
  try {
    const response = await fetch(url.href, { headers: { Accept: "text/html" }, redirect: "error" })
    const mark = response.headers.get(MARK)
    // A newer build's page belongs to the next visit, through the worker.
    if (!response.ok || mark?.split(".")[0] !== BUILD) return
    const html = await response.text()
    const assets = await open(ASSETS)
    const files = [...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? [])]
    await Promise.all(files.map(async (file) => {
      if (await assets?.match(file)) return
      const built = await fetch(file)
      // Answered with a page: the file isn't there, so neither is a copy.
      if (!built.ok || built.redirected || built.headers.get("content-type")?.includes("text/html")) throw new Error("A built file is missing.")
      await assets?.put(file, built)
    }))
    if (started === generation) await pages.put(url.href, stamped(html, response))
  } catch {
    // No copy: the page loads from the server next time.
  }
}

let keeping: ReturnType<typeof setTimeout> | undefined
/** Keeps the page on screen, and the Overview most visits start on, once things are quiet. */
export function keepCurrentPage(wait = 2500) {
  clearTimeout(keeping)
  keeping = setTimeout(() => {
    void keepPage(window.location.pathname + window.location.search).then(() => keepPage("/"))
  }, wait)
}

/** Whether the person has done something since the page opened. */
let touched = false

type Opened = { copy: boolean; storedAt?: number; outcome?: "same-build" | "new-build" | "moved" | "offline" }

/** Asks the worker how this page was opened, and waits for its check with the server. */
function howOpened(): Promise<Opened> {
  const worker = navigator.serviceWorker?.controller
  if (!worker) return Promise.resolve({ copy: false })
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    const giveUp = setTimeout(() => resolve({ copy: true, outcome: "offline" }), 15_000)
    port1.onmessage = (event) => { clearTimeout(giveUp); resolve(event.data as Opened) }
    worker.postMessage({ type: "opened", url: window.location.href.split("#")[0] }, [port2])
  })
}

/**
 * Runs once in the frame around the signed-in pages. Starts the worker, and
 * when the page came from a copy, brings its numbers up to date.
 */
export function startPageCopies() {
  if (!enabled() || !("serviceWorker" in navigator)) return () => {}
  const touch = () => { touched = true }
  for (const event of ["pointerdown", "keydown"] as const) window.addEventListener(event, touch, { once: true, capture: true })
  void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {})
  void howOpened().then(({ copy, storedAt = 0, outcome }) => {
    if (!copy) return keepCurrentPage()
    openedFrom = storedAt
    // Signed out, or this address now leads elsewhere: load it for real.
    if (outcome === "moved") return window.location.reload()
    if (outcome === "new-build") {
      // Athena was updated. The new version is already here, so switch to it,
      // unless they have started doing something.
      if (!touched) return window.location.reload()
      return
    }
    // The data behind the page: shown from the copies, checked with the server.
    void activeRouter()?.invalidate()
  })
  const stop = activeRouter()?.subscribe("onResolved", () => keepCurrentPage())
  return () => {
    stop?.()
    clearTimeout(keeping)
    for (const event of ["pointerdown", "keydown"] as const) window.removeEventListener(event, touch, { capture: true })
  }
}
