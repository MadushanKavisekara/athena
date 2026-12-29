import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import vm from "node:vm"
import { requestStorage, type RequestState } from "../src/server/context"
import { createSessionValue, SESSION_COOKIE } from "../src/lib/auth/session"
import { currentBinding, db, dbReady } from "../src/db"
import { appUsers } from "../src/db/schema"

/**
 * The browser's copies of pages (public/sw.js, src/server/gate.ts): what may
 * be kept, and that a copy never outlives a sign-in, an account or a version.
 */
if (process.env.DATABASE !== "memory") throw new Error("These tests require the in-memory database.")
process.env.SESSION_SECRET = randomBytes(32).toString("base64")
process.env.APP_URL = "http://localhost:3000"
delete process.env.DEV_AUTH_EMAIL

const ORIGIN = "http://localhost:3000"
let checks = 0
async function check(label: string, run: () => unknown | Promise<unknown>) {
  await run()
  checks++
  console.log(`PASS  ${label}`)
}

/* ------------------------------------------------------------------ */
/* A browser's Cache Storage and events, enough to run the worker       */
/* ------------------------------------------------------------------ */

type Reply = { status?: number; mark?: string; body?: string; redirected?: boolean; type?: string }

function browser() {
  const stores = new Map<string, Map<string, Response>>()
  const address = (key: string | Request) => new URL(typeof key === "string" ? key : key.url, ORIGIN).href
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const entries = stores.get(name)!
    return {
      match: async (key: string) => entries.get(address(key))?.clone(),
      put: async (key: string, value: Response) => { entries.set(address(key), value) },
      keys: async () => [...entries.keys()],
      delete: async (key: string) => entries.delete(address(key)),
    }
  }
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (key: string, { cacheName }: { cacheName: string }) => stores.get(cacheName)?.get(address(key))?.clone(),
  }
  const listeners = new Map<string, (event: unknown) => void>()
  let page: Reply | Error = {}
  let file: Reply = { type: "text/javascript", body: "file" }
  const asked: string[] = []
  const fetch = async (request: string | { url: string }) => {
    const url = address(request as Request)
    asked.push(url)
    if (page instanceof Error) throw page
    const answer = url.includes("/assets/") ? file : page
    const response = new Response(answer.body ?? "<html>/assets/app-1.js</html>", {
      status: answer.status ?? 200,
      headers: { "content-type": answer.type ?? "text/html", ...(answer.mark ? { "X-Athena-Copy": answer.mark } : {}) },
    })
    Object.defineProperty(response, "type", { value: "basic" })
    if (answer.redirected) Object.defineProperty(response, "redirected", { value: true })
    return response
  }
  const self = {
    location: { origin: ORIGIN }, skipWaiting() {}, clients: { claim() {} }, registration: {},
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
  }
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch, URL, Response, Headers, Request, Set, Map, Promise, Date, Number, console })

  return {
    stores, asked,
    server(reply: Reply | Error) { page = reply },
    files(reply: Reply) { file = reply },
    keptFiles: () => [...(stores.get("athena-assets-v2")?.keys() ?? [])],
    pages: () => [...(stores.get("athena-pages-v1")?.keys() ?? [])],
    /** Opens an address. Returns what the browser got, or null when the worker left it alone. */
    async visit(path: string, init: { method?: string; mode?: string } = {}) {
      let reply: Promise<Response> | undefined
      const work: Promise<unknown>[] = []
      listeners.get("fetch")!({
        request: { url: ORIGIN + path, method: init.method ?? "GET", mode: init.mode ?? "navigate" },
        preloadResponse: Promise.resolve(undefined),
        respondWith: (value: Promise<Response>) => { reply = value },
        waitUntil: (value: Promise<unknown>) => { work.push(value) },
      })
      const response = reply ? await reply.catch(() => null) : null
      const text = await response?.clone().text()
      await Promise.all(work)
      return { handled: Boolean(reply), text }
    },
    /** What the opened page hears back. */
    async opened(path: string) {
      return new Promise<{ copy: boolean; outcome?: string }>((resolve) => listeners.get("message")!({
        data: { type: "opened", url: ORIGIN + path }, ports: [{ postMessage: resolve }], waitUntil() {},
      }))
    },
  }
}

async function main() {
  await dbReady
  await db.insert(appUsers).values([{ email: "one@example.com", role: "owner" }, { email: "two@example.com", role: "member" }])
  const { guardRequest } = await import("../src/server/gate")

  /** A request through the front door, as src/start.ts runs it. */
  const ask = (path: string, options: { email?: string; method?: string; serverFn?: boolean; status?: number; copyable?: boolean } = {}) => {
    const state: RequestState = { database: currentBinding(), waitUntil() {}, changed: false, memo: new Map(), nonce: "n" }
    const headers = new Headers({ origin: ORIGIN })
    if (options.email) headers.set("cookie", `${SESSION_COOKIE}=${createSessionValue(options.email)}`)
    return requestStorage.run(state, () => guardRequest(new Request(ORIGIN + path, { method: options.method, headers }), {
      serverFn: options.serverFn ?? false, nonce: "n",
      next: async () => {
        if (options.copyable === false) state.copyable = false
        return new Response("page", { status: options.status ?? 200 })
      },
    }))
  }
  const mark = async (...args: Parameters<typeof ask>) => (await ask(...args)).headers.get("X-Athena-Copy")

  await check("only a signed-in person's pages and page data may be kept", async () => {
    assert.ok(await mark("/", { email: "one@example.com" }))
    assert.ok(await mark("/_serverFn/abc", { email: "one@example.com", serverFn: true }))
    assert.equal(await mark("/login"), null)
    assert.equal(await mark("/share/token"), null)
    assert.equal(await mark("/_serverFn/abc", { serverFn: true }), null)
    assert.equal(await mark("/", { email: "stranger@example.com" }), null)
  })
  await check("saves, errors, files and sign-in steps are never kept", async () => {
    const email = "one@example.com"
    assert.equal(await mark("/_serverFn/abc", { email, serverFn: true, method: "POST" }), null)
    assert.equal(await mark("/", { email, status: 500 }), null)
    assert.equal(await mark("/", { email, copyable: false }), null)
    for (const path of ["/api/avatar/x", "/oauth/authorize", "/welcome"]) assert.equal(await mark(path, { email }), null, path)
  })
  await check("the mark tells people apart without naming them", async () => {
    const [one, two] = [await mark("/", { email: "one@example.com" }), await mark("/", { email: "two@example.com" })]
    assert.notEqual(one, two)
    assert.equal(one, await mark("/content", { email: "one@example.com" }))
    assert.ok(!one!.includes("one"))
  })

  await check("a page opens from its copy, and the copy is renewed", async () => {
    const b = browser()
    b.server({ mark: "v1.me", body: "first" })
    assert.equal((await b.visit("/")).text, "first")
    b.server({ mark: "v1.me", body: "second" })
    assert.equal((await b.visit("/")).text, "first")
    assert.equal((await b.opened("/")).outcome, "same-build")
    assert.equal((await b.visit("/")).text, "second")
  })
  await check("pages the server didn't mark are not kept", async () => {
    const b = browser()
    b.server({ body: "private" })
    await b.visit("/")
    assert.deepEqual(b.pages(), [])
  })
  await check("a copy is removed when the server sends the person elsewhere", async () => {
    for (const reply of [{ redirected: true, mark: "v1.me" }, { status: 403 }, { mark: "v1.someone" }]) {
      const b = browser()
      b.server({ mark: "v1.me" })
      await b.visit("/")
      await b.visit("/content")
      b.server(reply)
      await b.visit("/")
      assert.equal((await b.opened("/")).outcome, "moved")
      assert.deepEqual(b.pages(), [], JSON.stringify(reply))
    }
  })
  await check("a new version replaces every older copy", async () => {
    const b = browser()
    b.server({ mark: "v1.me" })
    await b.visit("/")
    await b.visit("/content")
    b.server({ mark: "v2.me", body: "new" })
    await b.visit("/")
    assert.equal((await b.opened("/")).outcome, "new-build")
    assert.deepEqual(b.pages(), [`${ORIGIN}/`])
    assert.equal((await b.visit("/")).text, "new")
  })
  await check("a server in trouble, or no connection, leaves the copy alone", async () => {
    const b = browser()
    b.server({ mark: "v1.me", body: "kept" })
    await b.visit("/")
    for (const reply of [{ status: 503 }, { status: 429 }, new Error("offline")]) {
      b.server(reply)
      assert.equal((await b.visit("/")).text, "kept")
      assert.equal((await b.opened("/")).outcome, "offline")
    }
  })
  await check("signing in, signing out and connecting an account remove the copies", async () => {
    for (const [path, method] of [["/login", "GET"], ["/api/auth/logout", "POST"], ["/api/auth/google/callback", "GET"]]) {
      const b = browser()
      b.server({ mark: "v1.me" })
      await b.visit("/")
      await b.visit(path, { method })
      assert.deepEqual(b.pages(), [], path)
      assert.ok(b.asked.at(-1)!.endsWith(path))
    }
  })
  await check("a missing built file is never kept, nor a page that needs it", async () => {
    for (const reply of [{ redirected: true, type: "text/html" }, { type: "text/html" }, { status: 404, type: "text/plain" }]) {
      const b = browser()
      b.server({ mark: "v1.me" })
      b.files(reply)
      await b.visit("/")
      await b.visit("/assets/app-1.js", { mode: "no-cors" })
      await new Promise((resolve) => setTimeout(resolve, 0))
      assert.deepEqual([b.pages(), b.keptFiles()], [[], []], JSON.stringify(reply))
      b.files({ type: "text/javascript", body: "file" })
      assert.equal((await b.visit("/assets/app-1.js", { mode: "no-cors" })).text, "file")
      await b.visit("/")
      assert.equal(b.pages().length, 1)
    }
    assert.equal((await ask("/assets/gone-1.js")).status, 404)
    assert.equal((await ask("/assets/gone-1.js", { email: "one@example.com" })).status, 404)
  })
  await check("shared links, agents and page data pass the worker by", async () => {
    const b = browser()
    for (const path of ["/share/abc", "/mcp", "/oauth/authorize", "/welcome"]) assert.equal((await b.visit(path)).handled, false, path)
    assert.equal((await b.visit("/_serverFn/abc", { mode: "cors" })).handled, false)
  })

  if (existsSync("dist/client/assets") && existsSync("dist/server/assets")) {
    await check("the browser and the server were built with the same version name", () => {
      const read = (dir: string) => readdirSync(dir).filter((file) => file.endsWith(".js")).map((file) => readFileSync(`${dir}/${file}`, "utf8"))
      const name = read("dist/server/assets").map((code) => code.match(/BUILD = "([a-z0-9]+)"/)?.[1]).find(Boolean)
      assert.ok(name, "The server's version name is missing.")
      assert.ok(read("dist/client/assets").some((code) => code.includes(name)), "The browser was built with another version name.")
    })
  }
  console.log(`\n${checks} checks passed.`)
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
