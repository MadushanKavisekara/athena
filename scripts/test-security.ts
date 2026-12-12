import assert from "node:assert/strict"
import { randomBytes, createHmac } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import module, { syncBuiltinESMExports } from "node:module"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { gzipSync } from "node:zlib"
import { mock } from "node:test"
import dns from "node:dns/promises"
import https from "node:https"
import http from "node:http"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { eq, sql } from "drizzle-orm"
import sharp from "sharp"
import { db, dbReady } from "../src/db"
import { bootstrapInstance } from "../src/db/bootstrap"
import { appUsers, channels, connections, metricDaily, workspaces, serverRequestLimits } from "../src/db/schema"
import { createSessionValue, readSession, SESSION_COOKIE } from "../src/lib/auth/session"
import { appOrigin, isSameOrigin, requestOrigin } from "../src/lib/appOrigin"
import { safeReturnTo } from "../src/lib/auth/login"
import { createLoginState, readLoginState } from "../src/lib/auth/loginState"
import { signValue } from "../src/lib/google/crypto"
import { createOAuthState, readOAuthState } from "../src/lib/google/oauth"
import { boundedFormData } from "../src/lib/requestBody"

if (process.env.DATABASE_URL !== "pglite://memory") throw new Error("Security tests require the in-process database.")
const testEnv: Record<string, string | undefined> = process.env
testEnv.NODE_ENV = "test"
process.env.SESSION_SECRET = randomBytes(32).toString("base64")
process.env.OAUTH_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64")
process.env.APP_URL = "http://localhost:3000"
delete process.env.DEV_AUTH_EMAIL

const cookieJar = new Map<string, string>()
Object.assign(globalThis, { __athenaSecurityCookies: cookieJar })
type ResolveContext = { parentURL?: string }
type ResolveResult = { url: string; shortCircuit?: boolean }
const registerHooks = (module as unknown as { registerHooks: (hooks: {
  resolve: (specifier: string, context: ResolveContext, nextResolve: (specifier: string, context: ResolveContext) => ResolveResult) => ResolveResult
}) => { deregister: () => void } }).registerHooks
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const files: Record<string, string> = {
      "@/server/request": "request.mjs",
    }
    if (files[specifier]) return { url: pathToFileURL(resolve("scripts/security-fixtures", files[specifier])).href, shortCircuit: true }
    return nextResolve(specifier, context)
  },
})
let checks = 0
async function check(label: string, run: () => unknown | Promise<unknown>) {
  await run()
  checks++
  console.log(`PASS  ${label}`)
}
function signedSession(value: unknown) {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url")
  return `${payload}.${createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("base64url")}`
}

async function main() {
  await dbReady
  await check("ownership migration preserves existing workspaces and scopes legacy settings to the original owner", async () => {
    const { PGlite } = await import("@electric-sql/pglite")
    const legacy = new PGlite()
    try {
      const files = readdirSync("drizzle").filter((file) => file.endsWith(".sql")).sort()
      for (const file of files.filter((file) => file < "0008")) await legacy.exec(readFileSync(resolve("drizzle", file), "utf8"))
      await legacy.exec(`INSERT INTO app_users (email, role) VALUES ('original@example.com', 'owner'), ('collaborator@example.com', 'member');
        INSERT INTO workspaces (id, name, slug, domain) VALUES ('existing-site', 'Existing site', 'existing', 'example.com');
        INSERT INTO annotations (id, date, title) VALUES ('existing-event', '2026-01-01', 'Existing event');
        INSERT INTO settings (key, value) VALUES ('bing_api_key', '"encrypted-test-value"'), ('ai_referrer_patterns', '{}');`)
      for (const file of files.filter((file) => file >= "0008")) await legacy.exec(readFileSync(resolve("drizzle", file), "utf8"))
      const { rows } = await legacy.query<{ id: string; owner_email: string }>("SELECT id, owner_email FROM workspaces")
      assert.deepEqual(rows, [{ id: "existing-site", owner_email: "original@example.com" }])
      assert.equal((await legacy.query<{ owner_email: string }>("SELECT owner_email FROM annotations")).rows[0].owner_email, "original@example.com")
      const keys = (await legacy.query<{ key: string }>("SELECT key FROM settings ORDER BY key")).rows.map((row) => row.key)
      assert.deepEqual(keys, ["ai_referrer_patterns:original@example.com", "bing_api_key:original@example.com"])
    } finally { await legacy.close() }
  })
  await check("bootstrap creates only the operator and channel definitions", async () => {
    assert.deepEqual(await bootstrapInstance("owner@example.com"), { created: true })
    assert.equal((await db.select().from(appUsers)).length, 1)
    assert.equal((await db.select().from(channels)).length, 3)
    assert.equal((await db.select().from(workspaces)).length, 0)
    assert.deepEqual(await bootstrapInstance("owner@example.com"), { created: false })
    await assert.rejects(bootstrapInstance("other@example.com"), /already has users/)
  })
  await db.insert(appUsers).values({ email: "member@example.com", role: "member" })
  await db.insert(workspaces).values({ ownerEmail: "owner@example.com", id: "ws_security", name: "Private test", slug: "private-test", domain: "example.com" })
  await check("sessions reject tampering, expired values and invalid signed shapes", () => {
    const token = createSessionValue("owner@example.com")
    assert.equal(readSession(token)?.email, "owner@example.com")
    for (const value of [token + ".extra", "garbage", token.slice(0, -2),
      signedSession({ email: 123, expiresAt: Date.now() + 1000 }),
      signedSession({ email: "owner@example.com", expiresAt: Date.now() - 1 }),
      signedSession({ email: "owner@example.com", expiresAt: Date.now() + 31 * 24 * 3600 * 1000 }),
    ]) assert.equal(readSession(value), null)
  })
  await check("return paths cannot redirect outside the installation", () => {
    for (const path of ["//evil.example", "/\\evil.example", "https://evil.example", "/\n/evil.example"]) assert.equal(safeReturnTo(path), "/")
    assert.equal(safeReturnTo("/data?source=gsc"), "/data?source=gsc")
  })
  await check("OAuth sign-in state rejects expired, malformed and replayed browser state", () => {
    const state = createLoginState("/data")
    assert.equal(readLoginState(state.state, state.nonce)?.returnTo, "/data")
    assert.equal(readLoginState(state.state, "another-browser"), null)
    assert.equal(readLoginState(state.state + ".extra", state.nonce), null)
    const payload = Buffer.from(JSON.stringify({ nonce: state.nonce, returnTo: "/data", createdAt: Date.now() - 601_000 })).toString("base64url")
    assert.equal(readLoginState(`${payload}.${signValue(`login:${payload}`)}`, state.nonce), null)
    const invalid = Buffer.from("{").toString("base64url")
    assert.equal(readLoginState(`${invalid}.${signValue(`login:${invalid}`)}`, state.nonce), null)
    const google = createOAuthState("ws_security", "/\\evil.example", "owner@example.com")
    assert.equal(readOAuthState(google.state).actorEmail, "owner@example.com")
    assert.equal(readOAuthState(google.state).returnTo, "/")
  })
  await check("origin checks reject hostile hosts and cross-origin browser posts", () => {
    assert.equal(requestOrigin({ url: "http://localhost:3000/api/import/gsc" }), "http://localhost:3000")
    assert.throws(() => requestOrigin({ url: "https://evil.example/api/import/gsc" }))
    assert.equal(isSameOrigin(new Request("http://localhost:3000/api/auth/logout", { headers: { origin: "https://evil.example" } })), false)
    assert.equal(isSameOrigin(new Request("http://localhost:3000/api/auth/logout", { headers: { origin: "http://localhost:3000" } })), true)
    delete process.env.APP_URL
    testEnv.NODE_ENV = "production"
    assert.throws(() => appOrigin(), /Set APP_URL/)
    process.env.APP_URL = "http://localhost:3000"
    testEnv.NODE_ENV = "test"
  })
  const { requireUser, requireOwner } = await import("../src/lib/auth/access")
  const { removeUser } = await import("../src/lib/auth/users")
  await check("every exported action refuses anonymous calls before doing work", async () => {
    cookieJar.clear()
    for (const file of readdirSync("src/server/actions").filter((f) => f.endsWith(".ts") && !["dispatch.ts", "registry.ts"].includes(f))) {
      const actions = await import(pathToFileURL(resolve("src/server/actions", file)).href)
      for (const [name, action] of Object.entries(actions)) {
        if (typeof action !== "function") continue
        try {
          const result = await action()
          assert.equal(result?.ok, false, `${file}:${name} accepted an anonymous request`)
        } catch (error) {
          assert.match((error as Error).message, /sign in|signed.in/i, `${file}:${name} did not stop at authentication`)
        }
      }
    }
    assert.equal((await db.select().from(metricDaily)).length, 0)
  })
  await check("users cannot access another person's workspaces or administer beta access", async () => {
    cookieJar.set(SESSION_COOKIE, createSessionValue("member@example.com"))
    assert.equal((await requireUser()).email, "member@example.com")
    await assert.rejects(requireOwner(), /Only the installation owner/)
    const { requireWorkspaceAccess } = await import("../src/lib/auth/access")
    await assert.rejects(requireWorkspaceAccess("ws_security"), /Workspace not found/)
    const { addPerson, removePerson } = await import("../src/server/actions/people")
    const invite = new FormData()
    invite.set("email", "unauthorized@example.com")
    assert.equal((await addPerson(null, invite)).ok, false)
    assert.equal((await removePerson("owner@example.com")).ok, false)

  })
  await check("revoking access takes effect on the next request", async () => {
    await removeUser("member@example.com")
    await assert.rejects(requireUser(), /Sign in first/)
  })
  type Handler = (input: { request: Request; params: Record<string, string> }) => Promise<Response> | Response
  /** A server route's handler, as TanStack Start would call it. */
  const routeHandler = async (file: string, method: "GET" | "POST") => {
    const { Route } = await import(pathToFileURL(resolve(file)).href) as { Route: { options: { server: { handlers: Record<string, Handler> } } } }
    const handler = Route.options.server.handlers[method]
    return (request: Request, params: Record<string, string> = {}) => handler({ request, params })
  }
  const { guardRequest } = await import("../src/server/gate")
  const guard = (request: Request, serverFn = false) =>
    guardRequest(request, { serverFn, nonce: Math.random().toString(36).slice(2), next: async () => new Response("ok") })
  await check("sensitive API routes reject direct anonymous calls", async () => {
    cookieJar.clear()
    const routes: Array<[string, "GET" | "POST"]> = [
      ["src/routes/api/auth/google/start.ts", "GET"], ["src/routes/api/auth/google/callback.ts", "GET"],
      ["src/routes/api/avatar/$id.ts", "GET"], ["src/routes/api/import/gsc.ts", "POST"],
    ]
    for (const [file, method] of routes) {
      const handler = await routeHandler(file, method)
      const response = await handler(new Request("http://localhost:3000/api/test", { method }), { id: "anything" })
      assert.equal(response.status, 401, file)
    }
  })
  await check("owner sessions cannot send cookies to a forged host", async () => {
    cookieJar.set(SESSION_COOKIE, createSessionValue("owner@example.com"))
    const POST = await routeHandler("src/routes/api/import/gsc.ts", "POST")
    assert.equal((await POST(new Request("http://localhost:3000/api/import/gsc", { method: "POST", headers: { origin: "https://evil.example" } }))).status, 403)
  })
  await check("connection summaries omit credentials and private configuration", async () => {
    await db.insert(connections).values({ id: "conn_security", workspaceId: "ws_security", provider: "gsc", credentials: { private: "test-only" }, config: { private: "test-only" } })
    const { getConnections } = await import("../src/db/queries")
    const [summary] = await getConnections("ws_security")
    assert.equal("credentials" in summary, false)
    assert.equal("config" in summary, false)
  })
  await check("changing Google accounts never inherits the previous refresh token", async () => {
    const { saveStoredGoogleCredential, getStoredGoogleCredential } = await import("../src/lib/google/credentials")
    await saveStoredGoogleCredential("ws_security", { refresh_token: "old-test-grant", access_token: "old-access" }, "old@example.com")
    await assert.rejects(saveStoredGoogleCredential("ws_security", { access_token: "new-access" }, "new@example.com"), /offline access/)
    assert.equal((await getStoredGoogleCredential("ws_security"))?.email, "old@example.com")
    await saveStoredGoogleCredential("ws_security", { refresh_token: "new-test-grant" }, "new@example.com")
    assert.equal((await getStoredGoogleCredential("ws_security"))?.tokens.access_token, undefined)
  })
  await check("upload limit applies to streams without Content-Length", async () => {
    let cancelled = false
    const stream = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(8)) }, cancel() { cancelled = true } })
    const request = new Request("http://localhost:3000/api/import/gsc", { method: "POST", body: stream, duplex: "half" } as RequestInit)
    await assert.rejects(boundedFormData(request, 10), /under 20 MB/)
    assert.equal(cancelled, true)
  })
  await check("audit skip rules cannot run pathological regular expressions", async () => {
    const { auditConfigSchema, defaultAuditConfig, isExcluded } = await import("../src/lib/audit/config")
    assert.equal(auditConfigSchema.safeParse({ ...defaultAuditConfig("example.com"), exclude: ["^/(a+)+$"] }).success, false)
    assert.equal(isExcluded("/blog/post", { ...defaultAuditConfig("example.com"), exclude: ["^/blog/.*$"] }), true)
    assert.equal(isExcluded("/blog/post", { ...defaultAuditConfig("example.com"), exclude: ["^/blog$"] }), false)
  })
  const { publicFetch, publicUrl, isPublicAddress, resolvePublicUrl } = await import("../src/lib/publicFetch")
  await check("network checks reject private, mapped, metadata and reserved addresses", async () => {
    for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "172.16.0.1", "192.168.0.1", "100.64.0.1", "0.0.0.0", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1", "2001:db8::1", "2002:7f00:1::1"]) assert.equal(isPublicAddress(ip), false, ip)
    assert.equal(isPublicAddress("8.8.8.8"), true)
    assert.equal(isPublicAddress("2606:4700:4700::1111"), true)
    for (const url of ["file:///etc/passwd", "http://localhost", "http://127.1", "http://2130706433", "http://[::1]", "https://user:pass@example.com", "https://example.com:8443"]) assert.throws(() => publicUrl(url), /Only public/)
    mock.method(dns, "lookup", async () => [{ address: "8.8.8.8", family: 4 }, { address: "127.0.0.1", family: 4 }])
    syncBuiltinESMExports()
    await assert.rejects(resolvePublicUrl("https://public.example"), /Only public/)
    mock.restoreAll()
    syncBuiltinESMExports()
  })
  await check("network connections pin DNS and block redirect and response-size bypasses", async () => {
    let requests = 0
    let dnsCalls = 0
    let redirect = false
    let compressed = false
    let invalidStatus = false
    mock.method(dns, "lookup", async () => { dnsCalls++; return [{ address: "8.8.8.8", family: 4 }] })
    const send = (_url: URL, options: https.RequestOptions, callback: (response: EventEmitter) => void) => {
      requests++
      const req = new EventEmitter() as EventEmitter & { end: () => void; destroy: (error: Error) => void }
      req.destroy = (error) => { req.emit("error", error) }
      req.end = () => queueMicrotask(() => {
        const lookup = options.lookup as (host: string, options: object, callback: (error: unknown, address: string, family: number) => void) => void
        lookup("public.example", {}, (_error, address, family) => { assert.equal(address, "8.8.8.8"); assert.equal(family, 4) })
        const response = Object.assign(new PassThrough(), { statusCode: invalidStatus ? 600 : redirect ? 302 : 200, headers: redirect ? { location: "http://127.0.0.1/private" } : compressed ? { "content-encoding": "gzip" } : {} })
        callback(response)
        response.end(compressed ? gzipSync(Buffer.from("ok!")) : Buffer.from("ok!"))
      })
      return req
    }
    mock.method(https, "request", send)
    mock.method(http, "request", send)
    syncBuiltinESMExports()
    assert.equal(await (await publicFetch("https://public.example")).text(), "ok!")
    assert.equal(dnsCalls, 1)
    redirect = true
    await assert.rejects(publicFetch("https://public.example"), /Only public/)
    assert.equal(requests, 2)
    redirect = false
    await assert.rejects(publicFetch("https://public.example", { maxBytes: 2 }), /too large/)
    compressed = true
    assert.equal(await (await publicFetch("https://public.example")).text(), "ok!")
    await assert.rejects(publicFetch("https://public.example", { maxBytes: 2 }), /too large/)
    compressed = false
    invalidStatus = true
    await assert.rejects(publicFetch("https://public.example"), /invalid response/)
    mock.restoreAll()
    syncBuiltinESMExports()
  })
  await check("the sign-in gate has exact public endpoints and no image-extension bypass", async () => {
    cookieJar.clear()
    assert.equal((await guard(new Request("http://localhost:3000/api/cron/unrelated"))).status, 401)
    assert.equal((await guard(new Request("http://localhost:3000/api/avatar/private.png"))).status, 401)
    assert.equal((await guard(new Request("http://localhost:3000/login/extra"))).status, 307)
    // Server functions let anonymous calls through to check sign-in
    // themselves, but never from another site.
    assert.equal((await guard(new Request("http://localhost:3000/_serverFn/x", { method: "POST", headers: { origin: "https://evil.example" } }), true)).status, 403)
  })
  await check("admin paths, cross-origin requests and private caching are enforced by the sign-in gate", async () => {
    const cookie = `${SESSION_COOKIE}=${createSessionValue("member@example.com")}`
    // The revocation test removed this person. Add them back for role checks.
    await db.insert(appUsers).values({ email: "member@example.com", role: "member" }).onConflictDoUpdate({ target: appUsers.email, set: { active: true } })
    for (const path of ["/settings/people"]) {
      assert.equal((await guard(new Request(`http://localhost:3000${path}`, { headers: { cookie } }))).status, 403)
    }
    const request = new Request("http://localhost:3000/content", { method: "POST", headers: { cookie, origin: "https://evil.example" } })
    assert.equal((await guard(request)).status, 403)
    const read = await guard(new Request("http://localhost:3000/content", { headers: { cookie } }))
    assert.equal(read.headers.get("cache-control"), "private, no-store")
    assert.equal(read.headers.get("access-control-allow-origin"), null)
    const policy = read.headers.get("content-security-policy") ?? ""
    assert.match(policy, /script-src 'self' 'nonce-[A-Za-z\d+/=]+' 'strict-dynamic'/)
    assert.equal(policy.includes("'unsafe-eval'"), false)
    const again = await guard(new Request("http://localhost:3000/content", { headers: { cookie } }))
    assert.notEqual(again.headers.get("content-security-policy"), policy)
  })
  await check("shared request limits cannot be bypassed by concurrent workers or expired windows", async () => {
    const { consumeRequestLimit, RequestLimitError, requestClient, requestLimitResponse } = await import("../src/lib/requestLimits")
    const attempts = await Promise.allSettled(Array.from({ length: 25 }, () => consumeRequestLimit("race", "private@example.com", { count: 3, seconds: 60 })))
    assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 3)
    for (const attempt of attempts) if (attempt.status === "rejected") assert.ok(attempt.reason instanceof RequestLimitError)
    const [row] = (await db.select().from(serverRequestLimits)).filter((r) => r.requestCount === 3)
    assert.match(row.key, /^[a-f0-9]{64}$/)
    await db.update(serverRequestLimits).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(serverRequestLimits.key, row.key))
    await consumeRequestLimit("race", "private@example.com", { count: 3, seconds: 60 })
    const [reset] = await db.select().from(serverRequestLimits).where(eq(serverRequestLimits.key, row.key))
    assert.equal(reset.requestCount, 1)
    assert.equal(requestLimitResponse(new RequestLimitError(50)).status, 429)
    assert.equal(requestLimitResponse(new Error("private database error")).status, 503)
    delete process.env.TRUSTED_PROXY_IP_HEADER
    assert.equal(requestClient(new Headers({ "x-forwarded-for": "8.8.8.8" })), "shared-installation")
    process.env.TRUSTED_PROXY_IP_HEADER = "x-real-ip"
    assert.equal(requestClient(new Headers({ "x-real-ip": "8.8.8.8" })), "8.8.8.8")
    delete process.env.TRUSTED_PROXY_IP_HEADER
  })
  await check("every public table has RLS and an unprivileged role cannot read or write private data", async () => {
    const result = await db.execute(sql`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`)
    const tables = Array.isArray(result) ? result : (result as unknown as { rows: { relname: string; relrowsecurity: boolean }[] }).rows
    assert.ok(tables.length >= 37)
    for (const table of tables) assert.equal(table.relrowsecurity, true, String(table.relname))
    await db.execute(sql`CREATE ROLE athena_test_anon NOLOGIN`)
    await db.execute(sql`GRANT USAGE ON SCHEMA public TO athena_test_anon`)
    await db.execute(sql`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO athena_test_anon`)
    await db.execute(sql`SET ROLE athena_test_anon`)
    try {
      assert.equal((await db.select().from(appUsers)).length, 0)
      assert.equal((await db.select().from(connections)).length, 0)
      assert.equal((await db.select().from(serverRequestLimits)).length, 0)
      await assert.rejects(db.insert(appUsers).values({ email: "attacker@example.com", role: "owner" }))
    } finally { await db.execute(sql`RESET ROLE`) }
  })
  await check("Google identities require a verified email and form/import inputs are bounded", async () => {
    const { verifiedGoogleProfileSchema, csvImportSchema, sourceFieldsSchema } = await import("../src/lib/inputSchemas")
    const { httpUrlSchema } = await import("../src/lib/webUrl")
    const { parseDate } = await import("../src/lib/importTargets")
    for (const value of ["2026-02-30", "31/04/2026", "2026-01-01<script>"]) assert.equal(parseDate(value), null)
    assert.equal(parseDate("2024-02-29T12:00:00Z"), "2024-02-29")
    for (const email_verified of [false, undefined, "true", 1]) assert.equal(verifiedGoogleProfileSchema.safeParse({ email: "a@example.com", email_verified }).success, false)
    assert.equal(verifiedGoogleProfileSchema.safeParse({ email: "a@example.com", email_verified: true }).success, true)
    for (const url of ["javascript:alert(1)", "data:text/html,test", "https://user:secret@example.com/"]) assert.equal(httpUrlSchema.safeParse(url).success, false)
    assert.equal(sourceFieldsSchema.safeParse({ ga4PropertyId: "1; DROP TABLE workspaces" }).success, false)
    const input = { workspaceId: "ws_security", targetId: "metrics", filename: "import.csv", mapping: {}, rows: [{ clicks: "1" }], defaultDate: "2026-02-30" }
    assert.equal(csvImportSchema.safeParse(input).success, false)
    assert.equal(csvImportSchema.safeParse({ ...input, defaultDate: "2026-02-28", rows: Array(5001).fill({ clicks: "1" }) }).success, false)
    cookieJar.set(SESSION_COOKIE, createSessionValue("owner@example.com"))
    const { importCsv } = await import("../src/server/actions/import")
    assert.equal((await importCsv(input)).ok, false)
    const rankings = await importCsv({ ...input, targetId: "rankings", defaultDate: "2026-02-28", mapping: { keyword: "keyword", position: "position", url: "url", date: "date" }, rows: [
      { keyword: "unsafe link", position: "1", url: "javascript:alert(1)", date: "2026-02-28" },
      { keyword: "unsafe date", position: "1", url: "https://example.com/", date: "2026-02-30" },
      { keyword: "safe keyword", position: "1", url: "https://example.com/", date: "2026-02-28" },
    ] })
    assert.ok(rankings.ok)
    assert.equal(rankings.imported, 1)
    assert.equal(rankings.skipped, 2)
    const { getWorkspaceById } = await import("../src/db/queries")
    assert.equal(await getWorkspaceById("ws_security'; DROP TABLE app_users; --"), null)
    assert.ok((await db.select().from(appUsers)).length > 0)
  })
  await check("photo uploads reject fake signatures and oversized images and strip appended content", async () => {
    const { prepareAvatar } = await import("../src/lib/avatarUpload")
    const valid = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#ffbb01" } }).png().toBuffer()
    const normalized = await prepareAvatar(Buffer.concat([valid, Buffer.from("<script>private-appended-content</script>")]))
    assert.equal((await sharp(normalized.bytes).metadata()).width, 2)
    assert.equal(normalized.bytes.includes(Buffer.from("private-appended-content")), false)
    const photo = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#ffbb01" } })
      .withExif({ IFD0: { Copyright: "private-exif-content" } }).jpeg().toBuffer()
    const cleanPhoto = await prepareAvatar(Buffer.concat([photo, Buffer.from("private-appended-content")]))
    assert.equal(cleanPhoto.contentType, "image/jpeg")
    assert.equal((await sharp(cleanPhoto.bytes).metadata()).width, 4)
    assert.equal(cleanPhoto.bytes.includes(Buffer.from("private-exif-content")), false)
    assert.equal(cleanPhoto.bytes.includes(Buffer.from("private-appended-content")), false)
    await assert.rejects(prepareAvatar(valid.subarray(0, 8)), /read safely/)
    await assert.rejects(prepareAvatar(Buffer.from('<svg onload="alert(1)"></svg>')), /Choose a JPG/)
    const huge = await sharp({ create: { width: 1025, height: 1025, channels: 3, background: "#ffbb01" } }).png().toBuffer()
    await assert.rejects(prepareAvatar(huge), /read safely/)
  })
  await check("cron rejects weak or incorrect secrets and production fails closed without private configuration", async () => {
    const { verifyCronSecret, assertProductionSecurity, safeErrorMessage } = await import("../src/lib/security")
    process.env.CRON_SECRET = "weak"
    assert.equal(verifyCronSecret(new Request("http://localhost:3000", { headers: { authorization: "Bearer weak" } })), false)
    process.env.CRON_SECRET = randomBytes(32).toString("base64")
    assert.equal(verifyCronSecret(new Request("http://localhost:3000", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })), true)
    assert.equal(verifyCronSecret(new Request("http://localhost:3000", { headers: { authorization: "Bearer wrong" } })), false)
    assert.equal(safeErrorMessage(new Error("private-key: secret; failed query with password"), "Check the connection."), "Check the connection.")
    const oldId = process.env.GOOGLE_CLIENT_ID, oldSecret = process.env.GOOGLE_CLIENT_SECRET
    testEnv.NODE_ENV = "production"
    delete process.env.GOOGLE_CLIENT_ID
    assert.throws(assertProductionSecurity, /Configure this installation/)
    process.env.GOOGLE_CLIENT_ID = "fixture-client"
    process.env.GOOGLE_CLIENT_SECRET = "fixture-secret"
    assert.doesNotThrow(assertProductionSecurity)
    process.env.NEXT_PUBLIC_DATABASE_PASSWORD = "fixture"
    assert.throws(assertProductionSecurity, /Private secrets/)
    delete process.env.NEXT_PUBLIC_DATABASE_PASSWORD
    if (oldId === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = oldId
    if (oldSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET; else process.env.GOOGLE_CLIENT_SECRET = oldSecret
    testEnv.NODE_ENV = "test"
  })
  await check("waitlist signup is idempotent and approval never shares an existing workspace", async () => {
    const POST = await routeHandler("src/routes/api/waitlist.ts", "POST")
    const signup = new Request("http://localhost:3000/api/waitlist", { method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/x-www-form-urlencoded" }, body: "email=route%40example.com&name=Route&website=example.com" })
    const submitted = await POST(signup)
    assert.equal(submitted.status, 303)
    assert.equal(submitted.headers.get("location"), "http://localhost:3000/waitlist?joined=1")
    assert.equal((await db.select().from(appUsers).where(eq(appUsers.email, "route@example.com"))).length, 0)
    assert.equal((await POST(new Request("http://localhost:3000/api/waitlist", { method: "POST", headers: { origin: "https://evil.example" }, body: "email=evil%40example.com" }))).status, 403)
    const { joinWaitlist } = await import("../src/lib/waitlist")
    const { addUser, getUser } = await import("../src/lib/auth/users")
    const { betaWaitlist } = await import("../src/db/schema")
    assert.equal((await joinWaitlist({ email: "BETA@example.com", name: "Beta", website: "example.com" })).ok, true)
    assert.equal(await getUser("beta@example.com"), null)
    await joinWaitlist({ email: "beta@example.com", name: "Changed", website: "" })
    const [waiting] = await db.select().from(betaWaitlist).where(eq(betaWaitlist.email, "beta@example.com"))
    assert.equal(waiting.name, "Beta")
    assert.equal(waiting.status, "waiting")
    await addUser("beta@example.com")
    assert.ok(await getUser("beta@example.com"))
    await joinWaitlist({ email: "beta@example.com", name: "Again", website: "" })
    const [approved] = await db.select().from(betaWaitlist).where(eq(betaWaitlist.email, "beta@example.com"))
    assert.equal(approved.status, "approved")
    cookieJar.set(SESSION_COOKIE, createSessionValue("beta@example.com"))
    const { getWorkspaces, getWorkspaceById } = await import("../src/db/queries")
    assert.equal((await getWorkspaces()).length, 0)
    assert.equal(await getWorkspaceById("ws_security"), null)
  })
  await check("a consumer creates multiple workspaces and cannot read or mutate someone else's data", async () => {
    const actions = await import("../src/server/actions/workspaces")
    const first = await actions.createWorkspace({ name: "My site", domain: "example.net", ownerEmail: "owner@example.com" } as Parameters<typeof actions.createWorkspace>[0])
    const second = await actions.createWorkspace({ name: "My site", domain: "example.org" })
    assert.ok(first.ok && second.ok)
    if (!first.ok || !second.ok) throw new Error("Workspace creation failed")
    assert.notEqual(first.slug, second.slug)
    const { getWorkspaces, getWorkspaceById } = await import("../src/db/queries")
    assert.equal((await getWorkspaces()).length, 2)
    assert.equal((await getWorkspaceById(first.workspaceId))?.ownerEmail, "beta@example.com")
    const { setActiveWorkspace } = await import("../src/server/actions/workspace")
    await assert.rejects(setActiveWorkspace("private-test"), /Workspace not found/)
    cookieJar.set("active_workspace", "private-test")
    const { getActiveWorkspace } = await import("../src/lib/workspace")
    assert.notEqual((await getActiveWorkspace()).workspace?.id, "ws_security")
    const { saveManualMetric, removeManualMetric } = await import("../src/server/actions/metrics")
    const form = new FormData()
    for (const [key, value] of Object.entries({ workspaceId: "ws_security", date: "2026-01-01", metricKey: "clicks", value: "42" })) form.set(key, value)
    await assert.rejects(saveManualMetric(null, form), /Workspace not found/)
    await assert.rejects(removeManualMetric("ws_security", "organic_search", "2026-01-01", "clicks"), /Workspace not found/)
    await assert.rejects(actions.deleteWorkspace("ws_security"), /Workspace not found/)
    const { importCsv } = await import("../src/server/actions/import")
    assert.equal((await importCsv({ workspaceId: "ws_security", targetId: "metrics", filename: "import.csv", mapping: {}, rows: [{ clicks: "1" }], defaultDate: "2026-01-01" })).ok, false)
    const GET = await routeHandler("src/routes/api/auth/google/start.ts", "GET")
    assert.equal((await GET(new Request("http://localhost:3000/api/auth/google/start?workspaceId=ws_security"))).status, 404)
    form.set("workspaceId", first.workspaceId)
    assert.equal((await saveManualMetric(null, form)).ok, true)
    const [metric] = await db.select().from(metricDaily).where(eq(metricDaily.workspaceId, first.workspaceId))
    assert.equal(metric.value, 42)
    assert.equal(metric.source, "manual")
    // The platform operator has the same workspace boundary as everyone else.
    cookieJar.set(SESSION_COOKIE, createSessionValue("owner@example.com"))
    assert.equal(await getWorkspaceById(first.workspaceId), null)
    await assert.rejects(actions.deleteWorkspace(first.workspaceId), /Workspace not found/)
    cookieJar.set(SESSION_COOKIE, createSessionValue("beta@example.com"))
    await actions.deleteWorkspace(first.workspaceId)
    await actions.deleteWorkspace(second.workspaceId)
  })
  await check("provider keys and annotations never leak across users", async () => {
    const { saveBingApiKey, getBingApiKey } = await import("../src/lib/bing/credentials")
    const { createAnnotation } = await import("../src/server/actions/annotations")
    const { getAnnotations } = await import("../src/db/queries")
    cookieJar.set(SESSION_COOKIE, createSessionValue("owner@example.com"))
    await saveBingApiKey("operator-only-key")
    const annotation = new FormData()
    for (const [key, value] of Object.entries({ workspaceId: "ws_security", scope: "all", date: "2026-01-01", title: "Private event", type: "other" })) annotation.set(key, value)
    assert.equal((await createAnnotation(null, annotation)).ok, true)
    cookieJar.set(SESSION_COOKIE, createSessionValue("beta@example.com"))
    assert.equal(await getBingApiKey(), null)
    await saveBingApiKey("beta-only-key")
    const { createWorkspace, deleteWorkspace } = await import("../src/server/actions/workspaces")
    const own = await createWorkspace({ name: "Private", domain: "example.net" })
    assert.ok(own.ok)
    if (!own.ok) throw new Error("Workspace creation failed")
    assert.equal((await getAnnotations(own.workspaceId)).length, 0)
    await deleteWorkspace(own.workspaceId)
    cookieJar.set(SESSION_COOKIE, createSessionValue("owner@example.com"))
    assert.equal(await getBingApiKey(), "operator-only-key")
    assert.equal((await getAnnotations("ws_security")).length, 1)
    const { removeUser, addUser } = await import("../src/lib/auth/users")
    await removeUser("beta@example.com")
    cookieJar.set(SESSION_COOKIE, createSessionValue("beta@example.com"))
    await assert.rejects(requireUser(), /Sign in first/)
    await addUser("beta@example.com")
    assert.equal(await getBingApiKey(), "beta-only-key")
  })
  await check("deleting the last workspace removes its private settings and returns to setup", async () => {
    cookieJar.set(SESSION_COOKIE, createSessionValue("owner@example.com"))
    const { settings } = await import("../src/db/schema")
    await db.insert(settings).values([{ key: "audit_config:ws_security", value: { site: "https://example.com" } }, { key: "posthog:ws_security", value: "encrypted" }])
    const { deleteWorkspace } = await import("../src/server/actions/workspaces")
    assert.equal((await deleteWorkspace("ws_security")).ok, true)
    assert.equal((await db.select().from(workspaces).where(eq(workspaces.id, "ws_security"))).length, 0)
    assert.equal((await db.select().from(settings)).filter((row) => row.key.includes("ws_security")).length, 0)
  })
  console.log(`\n${checks} security checks passed.`)
}

main().then(() => { hooks.deregister(); process.exit(0) }).catch((error) => {
  mock.restoreAll()
  console.error(error)
  process.exit(1)
})
