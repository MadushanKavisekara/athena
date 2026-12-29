/**
 * Athena's service worker: opens a page from the browser's own copy at once,
 * while the server is asked for the current one. The page then brings itself
 * up to date (src/lib/pageCopies.ts, which also explains what is kept and
 * when it is removed).
 *
 * It touches only full page loads and the app's own built files. Everything
 * else goes to the network untouched.
 */
const DATA = "athena-data-v1"
const PAGES = "athena-pages-v1"
const ASSETS = "athena-assets-v2"
const MARK = "X-Athena-Copy"
const STORED = "X-Athena-Stored"
const MAX_AGE = 3 * 24 * 60 * 60 * 1000
const MAX_ASSETS = 400
const MAX_PAGES = 60

/** Addresses that sign people in or out, or are not for signed-in people. */
const NEVER = /^\/(api|login|oauth|waitlist|welcome|share|mcp|privacy|terms|\.well-known)(\/|$)/
/** Passing through these means another person, or changed data, may follow. */
const RESETS = /^\/(api|login)(\/|$)/

/** What the server said about pages opened from a copy, for the page to ask. */
const checks = new Map()

self.addEventListener("install", () => self.skipWaiting())

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("athena-") && ![DATA, PAGES, ASSETS].includes(name)) await caches.delete(name)
    }
    await self.registration.navigationPreload?.enable()
    await self.clients.claim()
  })())
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.method === "GET" && url.pathname.startsWith("/assets/")) {
    event.respondWith(asset(request))
    return
  }
  if (request.mode !== "navigate") return
  if (request.method !== "GET" || RESETS.test(url.pathname)) {
    event.respondWith(reset().then(() => fromServer(event)))
    return
  }
  if (NEVER.test(url.pathname)) return
  event.respondWith(page(event, request.url.split("#")[0]))
})

self.addEventListener("message", (event) => {
  if (event.data?.type !== "opened") return
  const port = event.ports[0]
  const opened = checks.get(event.data.url)
  checks.delete(event.data.url)
  if (!opened) return port.postMessage({ copy: false })
  event.waitUntil(opened.check.then((outcome) => port.postMessage({ copy: true, storedAt: opened.storedAt, outcome })))
})

/** The server's answer. The browser may have asked already, while this worker started. */
async function fromServer(event) {
  const early = event.request.method === "GET" ? await event.preloadResponse : undefined
  return early ?? fetch(event.request)
}

async function reset() {
  await Promise.all([caches.delete(DATA), caches.delete(PAGES)]).catch(() => {})
}

/**
 * Whether an answer is the built file itself. While a new version is being
 * published, a file can be missing for a moment and answered with a page.
 */
const isFile = (response) => response.ok && !response.redirected && !response.headers.get("content-type")?.includes("text/html")

/** Keeps the built files a page names. Fails when one of them isn't there. */
async function keepFiles(assets, html) {
  const files = [...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? [])]
  await Promise.all(files.map(async (file) => {
    if (await assets.match(file)) return
    const response = await fetch(file)
    if (!isFile(response)) throw new Error("A built file is missing.")
    await assets.put(file, response)
  }))
}

/** Built files never change under the same name. */
async function asset(request) {
  const kept = await caches.match(request.url, { cacheName: ASSETS }).catch(() => undefined)
  if (kept) return kept
  const response = await fetch(request)
  if (isFile(response) && response.type === "basic") {
    const copy = response.clone()
    caches.open(ASSETS).then((cache) => cache.put(request.url, copy)).catch(() => {})
  }
  return response
}

const [buildOf, personOf] = [0, 1].map((part) => (response) => response.headers.get(MARK)?.split(".")[part])

async function page(event, url) {
  checks.delete(url)
  const copy = await caches.match(url, { cacheName: PAGES }).catch(() => undefined)
  if (!copy || Date.now() - Number(copy.headers.get(STORED)) > MAX_AGE) {
    const response = await fromServer(event)
    if (response.ok && response.headers.has(MARK)) event.waitUntil(keep(url, response.clone()).catch(() => {}))
    return response
  }
  const check = renew(event, url, copy).catch(() => "offline")
  checks.set(url, { check, storedAt: Number(copy.headers.get(STORED)) })
  event.waitUntil(check)
  return copy
}

/** Keeps a page once the files it needs are kept too, so it can always open. */
async function keep(url, response) {
  const html = await response.text()
  const assets = await caches.open(ASSETS)
  await keepFiles(assets, html)
  const headers = new Headers(response.headers)
  headers.set(STORED, String(Date.now()))
  const pages = await caches.open(PAGES)
  await pages.put(url, new Response(html, { status: 200, headers }))
  await trim(pages, MAX_PAGES)
  await trim(assets, MAX_ASSETS)
}

/** Drops the oldest entries over the limit. */
async function trim(cache, limit) {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)))
}

/** Compares a page just opened from its copy with the server, and renews the copy. */
async function renew(event, url, copy) {
  const response = await fromServer(event)
  // A server in trouble says nothing about the copy.
  if (response.status >= 500 || response.status === 429) return "offline"
  // Sent elsewhere (the sign-in page, usually) or no longer there.
  if (!response.ok || response.redirected || !response.headers.has(MARK) || personOf(response) !== personOf(copy)) {
    await reset()
    return "moved"
  }
  if (buildOf(response) !== buildOf(copy)) {
    await reset()
    await keep(url, response)
    return "new-build"
  }
  await keep(url, response)
  return "same-build"
}
