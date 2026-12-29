/**
 * Sharing a workspace: what viewers, editors, people limited to some pages
 * and strangers can reach, tried against the real saves and page loaders'
 * checks. After every refused save the workspace must be exactly as it was.
 */
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import module from "node:module"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { eq } from "drizzle-orm"
import { db, dbReady } from "../src/db"
import { bootstrapInstance } from "../src/db/bootstrap"
import * as schema from "../src/db/schema"
import { createSessionValue, SESSION_COOKIE } from "../src/lib/auth/session"

if (process.env.DATABASE !== "memory") throw new Error("Access tests require the in-memory database.")
process.env.SESSION_SECRET = randomBytes(32).toString("base64")
process.env.OAUTH_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64")
process.env.APP_URL = "http://localhost:3000"
delete process.env.DEV_AUTH_EMAIL

const jar = new Map<string, string>()
Object.assign(globalThis, { __athenaSecurityCookies: jar })
type Next = (specifier: string, context: object) => { url: string; shortCircuit?: boolean }
const hooks = (module as unknown as { registerHooks: (hooks: { resolve: (s: string, c: object, n: Next) => ReturnType<Next> }) => { deregister: () => void } }).registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/server/request") return { url: pathToFileURL(resolve("scripts/security-fixtures/request.mjs")).href, shortCircuit: true }
    return next(specifier, context)
  },
})

const OWNER = "owner@example.com", VIEWER = "viewer@example.com", EDITOR = "editor@example.com"
const WRITER = "writer@example.com", STRANGER = "stranger@example.com"
const WS = "ws_shared"

let checks = 0
async function check(label: string, run: () => unknown | Promise<unknown>) {
  await run()
  checks++
  console.log(`PASS  ${label}`)
}
const signIn = (email: string) => { jar.clear(); jar.set(SESSION_COOKIE, createSessionValue(email)) }
const form = (values: Record<string, string | File>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries({ workspaceId: WS, ...values })) data.set(key, value)
  return data
}

/** Every row of every table a save could touch, to prove nothing moved. */
const TABLES = [
  schema.workspaces, schema.connections, schema.metricDaily, schema.annotations, schema.keywords, schema.keywordRankings,
  schema.contentItems, schema.competitors, schema.backlinkSnapshots, schema.aiCitations, schema.bingAiImports,
  schema.auditRuns, schema.imports, schema.workspaceMembers, schema.settings, schema.seoDataConnections, schema.indexRuns,
]
const snapshot = async () => JSON.stringify(await Promise.all(TABLES.map((table) => db.select().from(table))))

async function refused(label: string, run: () => Promise<unknown>) {
  const before = await snapshot()
  let result: unknown
  try { result = await run() } catch { result = { ok: false } }
  assert.equal((result as { ok?: boolean } | undefined)?.ok, false, `${label} was not refused`)
  assert.equal(await snapshot(), before, `${label} changed something`)
}
async function works(label: string, run: () => Promise<unknown>) {
  const result = await run() as { ok?: boolean; error?: string } | undefined
  assert.ok(result === undefined || result.ok === true, `${label} should work: ${result?.error}`)
}

async function main() {
  await dbReady
  await bootstrapInstance(OWNER)
  await db.insert(schema.appUsers).values([VIEWER, EDITOR, WRITER, STRANGER].map((email) => ({ email, role: "member" })))
  await db.insert(schema.workspaces).values([
    { id: WS, ownerEmail: OWNER, name: "Shared", slug: "shared", domain: "example.com", shareToken: "secret-token", indexNowKey: "secret-key", gscProperty: "sc-domain:example.com" },
    { id: "ws_private", ownerEmail: OWNER, name: "Private", slug: "private", domain: "private.example" },
  ])
  const today = "2026-12-01"
  await db.insert(schema.keywords).values([
    { id: "kw_1", workspaceId: WS, keyword: "first keyword", isTarget: true, priority: "medium" },
    { id: "kw_2", workspaceId: WS, keyword: "second keyword", isTarget: true, priority: "medium" },
  ])
  await db.insert(schema.contentItems).values([
    { id: "content_1", workspaceId: WS, title: "First blog", status: "planned", sortOrder: 1 },
    { id: "content_2", workspaceId: WS, title: "Second blog", status: "planned", sortOrder: 2 },
  ])
  await db.insert(schema.competitors).values({ id: "comp_1", workspaceId: WS, domain: "rival.example", name: "Rival" })
  await db.insert(schema.auditRuns).values([1, 2].map((n) => ({ id: `audit_${n}`, workspaceId: WS, status: "done", site: "https://example.com", startedAt: new Date() })))
  await db.insert(schema.backlinkSnapshots).values({ workspaceId: WS, date: "2026-11-01", referringDomains: 1, totalBacklinks: 1, newDomains: 0, lostDomains: 0, source: "manual" })

  const load = <T,>(name: string) => import(pathToFileURL(resolve("src/server/actions", `${name}.ts`)).href) as Promise<T>
  const access = await load<typeof import("../src/server/actions/access")>("access")
  const annotations = await load<typeof import("../src/server/actions/annotations")>("annotations")
  const ai = await load<typeof import("../src/server/actions/aiSearch")>("aiSearch")
  const audits = await load<typeof import("../src/server/actions/audits")>("audits")
  const backlinks = await load<typeof import("../src/server/actions/backlinks")>("backlinks")
  const bing = await load<typeof import("../src/server/actions/bing")>("bing")
  const bingAi = await load<typeof import("../src/server/actions/bingAi")>("bingAi")
  const citations = await load<typeof import("../src/server/actions/citations")>("citations")
  const competitors = await load<typeof import("../src/server/actions/competitors")>("competitors")
  const content = await load<typeof import("../src/server/actions/content")>("content")
  const dataforseo = await load<typeof import("../src/server/actions/dataforseo")>("dataforseo")
  const google = await load<typeof import("../src/server/actions/google")>("google")
  const importer = await load<typeof import("../src/server/actions/import")>("import")
  const indexing = await load<typeof import("../src/server/actions/indexing")>("indexing")
  const indexnow = await load<typeof import("../src/server/actions/indexnow")>("indexnow")
  const keywords = await load<typeof import("../src/server/actions/keywords")>("keywords")
  const metrics = await load<typeof import("../src/server/actions/metrics")>("metrics")
  const performance = await load<typeof import("../src/server/actions/performance")>("performance")
  const posthog = await load<typeof import("../src/server/actions/posthog")>("posthog")
  const research = await load<typeof import("../src/server/actions/research")>("research")
  const searchDetail = await load<typeof import("../src/server/actions/searchDetail")>("searchDetail")
  const sidebar = await load<typeof import("../src/server/actions/sidebar")>("sidebar")
  const sync = await load<typeof import("../src/server/actions/sync")>("sync")
  const tables = await load<typeof import("../src/server/actions/tableImport")>("tableImport")
  const visitors = await load<typeof import("../src/server/actions/visitors")>("visitors")
  const workspace = await load<typeof import("../src/server/actions/workspace")>("workspace")
  const workspaces = await load<typeof import("../src/server/actions/workspaces")>("workspaces")
  const { getOpenWorkspace, getActiveWorkspace, getPageWorkspace, publicWorkspace } = await import("../src/lib/workspace")
  const { requirePageAccess } = await import("../src/lib/auth/access")
  const { buildOverview } = await import("../src/server/overview")

  /** Every save tied to a page, in an order that works from start to finish. */
  const edits: { name: string; pages: string[]; run: () => Promise<unknown> }[] = [
    { name: "add marker", pages: ["/annotations"], run: () => annotations.createAnnotation(null, form({ date: today, title: "Launch", type: "other", scope: "all" })) },
    { name: "save backlinks", pages: ["/backlinks"], run: () => backlinks.saveBacklinkSnapshot(null, form({ date: today, referringDomains: "5", totalBacklinks: "9", domainRating: "", newDomains: "1", lostDomains: "0" })) },
    { name: "delete backlinks", pages: ["/backlinks"], run: () => backlinks.deleteBacklinkSnapshot(WS, "2026-11-01") },
    { name: "log citation", pages: ["/ai-search"], run: () => citations.logCitationCheck(null, form({ prompt: "Best tool?", platform: "chatgpt", checkedAt: today })) },
    { name: "track question", pages: ["/ai-search"], run: () => ai.trackQuestions(WS, "What is the best tool?") },
    { name: "weekly check", pages: ["/ai-search"], run: () => ai.setWeeklyAiCheck(WS, true) },
    { name: "stop tracking", pages: ["/ai-search"], run: () => ai.stopTrackingQuestion(WS, "What is the best tool?") },
    { name: "import Bing file", pages: ["/ai-search"], run: () => bingAi.importBingAiReport(null, form({ periodFrom: "2026-11-01", periodTo: "2026-11-30", file: new File(["Page,Citations\nhttps://example.com/a,3\n"], "bing.csv") })) },
    { name: "add competitor", pages: ["/competitors"], run: () => competitors.addCompetitor(null, form({ domain: "other.example" })) },
    { name: "add gap target", pages: ["/competitors", "/keywords"], run: () => competitors.addGapTarget({ workspaceId: WS, keyword: "gap keyword", volume: 10, difficulty: 5 }) },
    { name: "remove competitor", pages: ["/competitors"], run: async () => { await competitors.removeCompetitor(WS, "comp_1"); return { ok: true } } },
    { name: "add blog", pages: ["/content"], run: () => content.saveContentItem(null, form({ title: "New blog", status: "planned" })) },
    { name: "edit blog", pages: ["/content"], run: () => content.updateContentItem(WS, "content_1", { notes: "Edited" }) },
    { name: "move blog", pages: ["/content"], run: () => content.moveContentItem({ workspaceId: WS, id: "content_1", status: "writing", orderedIds: ["content_1"] }) },
    { name: "delete blog", pages: ["/content"], run: () => content.deleteContentItem(WS, "content_2") },
    { name: "import blogs", pages: ["/content"], run: () => tables.runTableImport({ workspaceId: WS, entity: "content", filename: "b.csv", mapping: { T: "title" }, rows: [{ T: "Imported blog" }] }) },
    { name: "add keywords", pages: ["/keywords"], run: () => keywords.addTargetKeywords(null, form({ keywords: "third keyword" })) },
    { name: "edit keyword", pages: ["/keywords"], run: () => keywords.updateTargetKeyword(null, form({ id: "kw_1", keyword: "first keyword", priority: "high" })) },
    { name: "save position", pages: ["/keywords"], run: () => keywords.saveKeywordPosition(null, form({ keyword: "first keyword", date: today, position: "4" })) },
    { name: "start blog", pages: ["/keywords", "/content"], run: () => keywords.createBriefFromKeyword(WS, "kw_1") },
    { name: "remove keyword", pages: ["/keywords"], run: () => keywords.removeTargetKeyword(WS, "kw_2") },
    { name: "import keywords", pages: ["/keywords"], run: () => tables.runTableImport({ workspaceId: WS, entity: "keyword", filename: "k.csv", mapping: { K: "keyword" }, rows: [{ K: "imported keyword" }] }) },
    { name: "mark issue done", pages: ["/audits"], run: () => audits.toggleAuditIssue(WS, "issue", true) },
    { name: "audit settings", pages: ["/audits"], run: () => audits.saveAuditSettings(null, form({ site: "https://example.com" })) },
    { name: "delete audit", pages: ["/audits"], run: () => audits.deleteAuditRun(WS, "audit_1") },
    { name: "research keywords", pages: ["/research", "/keywords"], run: () => research.addResearchKeywords(WS, [{ keyword: "found keyword" }]) },
    { name: "research ideas", pages: ["/research", "/content"], run: () => research.addResearchIdeas(WS, [{ title: "Found idea" }]) },
  ]
  /** Refused for lack of access, not because the sample has no connection. */
  const guarded: { name: string; run: () => Promise<unknown> }[] = [
    { name: "run audit", run: () => audits.startAudit(WS) },
    { name: "check pages", run: () => indexing.startIndexCheck(WS) },
    { name: "paid AI check", run: () => ai.checkTrackedQuestion(WS, "What is the best tool?", ["chatgpt"], 1000) },
    { name: "paid overview check", run: () => ai.checkAiOverviews(WS, ["kw_1"], 1000) },
    { name: "paid search", run: () => dataforseo.searchDataForSeo(null, form({ kind: "keywords", target: "example.com" })) },
    { name: "save research view", run: () => dataforseo.bookmarkResearch(null, form({ id: "0", name: "x" })) },
  ]
  /** The owner's alone, however much someone may edit. */
  const ownerOnly: { name: string; run: () => Promise<unknown> }[] = [
    { name: "invite", run: () => access.inviteMember(WS, "friend@example.com", { level: "edit", pages: null }) },
    { name: "change own access", run: () => access.changeMember(WS, EDITOR, { level: "edit", pages: null }) },
    { name: "remove someone", run: () => access.removeMemberAccess(WS, VIEWER) },
    { name: "preview", run: () => access.startPreview(WS, "x", { level: "view", pages: null }) },
    { name: "enter a number", run: () => metrics.saveManualMetric(null, form({ date: today, metricKey: "clicks", value: "1" })) },
    { name: "import CSV", run: () => importer.importCsv({ workspaceId: WS, targetId: "metrics", filename: "a.csv", mapping: { date: "d" }, rows: [{ d: today }], defaultDate: today }) },
    { name: "hide pages", run: () => sidebar.updateHiddenPages(WS, ["/content"]) },
    { name: "turn page on", run: () => sidebar.turnPageBackOn(WS, "/content") },
    { name: "rename", run: () => workspaces.updateWorkspaceBasics(null, form({ id: WS, name: "Taken", domain: "taken.example" })) },
    { name: "share link", run: () => workspaces.createShareLink(WS) },
    { name: "share link off", run: () => workspaces.turnOffShareLink(WS) },
    { name: "archive", run: () => workspaces.archiveWorkspace(WS) },
    { name: "delete", run: () => workspaces.deleteWorkspace(WS) },
    { name: "PostHog off", run: () => posthog.disconnectPostHog(WS) },
    { name: "PostHog on", run: () => posthog.connectPostHog(null, form({ region: "us", projectId: "1", apiKey: "k" })) },
    { name: "Google property", run: () => google.saveGoogleProperties(form({ gscProperty: "" })) },
    { name: "Bing site", run: () => bing.chooseBingSite(form({ siteUrl: "https://example.com/" })) },
    { name: "sync", run: () => sync.syncSourceNow(form({ provider: "gsc" })) },
    { name: "IndexNow key", run: () => indexnow.createIndexNowKey(WS) },
    { name: "visitor setup", run: () => visitors.saveVisitorSetup(WS, {} as never) },
    { name: "read visitor setup", run: () => visitors.loadVisitorSetup(WS) },
    { name: "DataForSEO account", run: () => dataforseo.connectDataForSeo(null, form({ login: "a@example.com", password: "p", dailyLimit: "1" })) },
    { name: "DataForSEO limit", run: () => dataforseo.changeDataForSeoLimit(null, form({ dailyLimit: "100" })) },
    { name: "DataForSEO charge", run: () => dataforseo.recordResearchCharge(null, form({ id: "0", cost: "1", verified: "on" })) },
  ]

  await check("only the owner can invite, and the details are checked", async () => {
    signIn(OWNER)
    const all = { level: "view", pages: null } as const
    await refused("a bad email", () => access.inviteMember(WS, "nope", all))
    await refused("inviting yourself", () => access.inviteMember(WS, OWNER, all))
    await refused("no pages", () => access.inviteMember(WS, VIEWER, { level: "view", pages: [] }))
    await refused("made-up pages", () => access.inviteMember(WS, VIEWER, { level: "view", pages: ["/settings", "/nope"] }))
    await refused("a made-up level", () => access.inviteMember(WS, VIEWER, { level: "owner" as never, pages: null }))
    await works("viewer", () => access.inviteMember(WS, "  Viewer@Example.com ", all))
    await refused("inviting twice", () => access.inviteMember(WS, VIEWER, all))
    await works("editor", () => access.inviteMember(WS, EDITOR, { level: "edit", pages: null }))
    await works("writer", () => access.inviteMember(WS, WRITER, { level: "edit", pages: ["/content", "/nope"] }))
    const [writer] = await db.select().from(schema.workspaceMembers).where(eq(schema.workspaceMembers.email, WRITER))
    assert.deepEqual(writer.pages, ["/content"])
    const [viewer] = await db.select().from(schema.workspaceMembers).where(eq(schema.workspaceMembers.email, VIEWER))
    assert.equal(viewer.pages, null)
  })

  await check("a stranger can reach nothing and change nothing", async () => {
    signIn(STRANGER)
    for (const { name, run } of [...edits, ...guarded, ...ownerOnly]) await refused(`stranger: ${name}`, run)
    await assert.rejects(requirePageAccess(WS, "/"), /Workspace not found/)
    await assert.rejects(workspace.setActiveWorkspace("shared"), /Workspace not found/)
    jar.set("active_workspace", "shared")
    assert.equal((await getOpenWorkspace()).workspace, null)
  })

  await check("a viewer sees every page and changes nothing", async () => {
    signIn(VIEWER)
    for (const { name, run } of [...edits, ...guarded, ...ownerOnly]) await refused(`viewer: ${name}`, run)
    const open = await getOpenWorkspace()
    assert.equal(open.workspace?.id, WS)
    assert.deepEqual(open.access, { role: "view", pages: null })
    for (const page of ["/", "/organic", "/content", "/keywords", "/research/saved"]) assert.equal((await getPageWorkspace(page)).workspace?.id, WS)
    assert.equal((await getActiveWorkspace()).workspace, null, "Settings must stay closed")
    await performance.refreshPerformance(WS)
    await assert.rejects(workspace.setActiveWorkspace("private"), /Workspace not found/)
  })

  await check("the owner's secrets stay out of what a shared workspace sends to the browser", async () => {
    signIn(VIEWER)
    const { workspace: open, access: mine } = await getOpenWorkspace()
    const sent = JSON.stringify(publicWorkspace(open!, mine))
    for (const secret of ["secret-token", "secret-key", "sc-domain", OWNER]) assert.ok(!sent.includes(secret), `${secret} was sent`)
  })

  await check("someone limited to Content can edit it and reach nothing else", async () => {
    signIn(WRITER)
    for (const { name, pages, run } of edits.filter((edit) => edit.pages.some((page) => page !== "/content"))) await refused(`writer: ${name} (${pages})`, run)
    for (const { name, run } of [...guarded, ...ownerOnly]) await refused(`writer: ${name}`, run)
    assert.equal((await getPageWorkspace("/content")).workspace?.id, WS)
    for (const page of ["/", "/organic", "/ai-search", "/visitors", "/recordings", "/audits", "/research/saved"]) {
      assert.equal((await getPageWorkspace(page)).workspace, null, `${page} opened`)
    }
    await assert.rejects(searchDetail.loadTopSearches(WS, today, today, today, today), /isn't shared/)
    await assert.rejects(searchDetail.loadOrganicTables(WS, {}), /isn't shared/)
    await assert.rejects(performance.performanceAppearances(WS, {}), /isn't shared/)
    await assert.rejects(visitors.loadRecording(WS, "session-12345"), /isn't shared/)
    await assert.rejects(audits.getAuditProgress("audit_1"), /isn't shared/)
    await works("writer: add blog", () => content.saveContentItem(null, form({ title: "Writer's blog", status: "planned" })))
  })

  await check("the Overview leaves out numbers from pages that aren't shared", async () => {
    const { upsertFacts } = await import("../src/db/facts")
    await upsertFacts([
      { workspaceId: WS, date: today, metricKey: "clicks", channelId: "organic_search", value: 777, source: "manual" },
      { workspaceId: WS, date: today, metricKey: "ai_sessions", channelId: "ai_search", value: 555, source: "manual" },
    ])
    const [row] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, WS))
    const range = { range: "custom", from: today, to: today }
    const only = (pages: string[]) => buildOverview(row, range, { searchDetail: false, access: { role: "view", pages } })
    const full = JSON.stringify(await buildOverview(row, range, { searchDetail: false }))
    assert.ok(full.includes("777") && full.includes("555") && full.includes("First blog"), "the owner's Overview should have it all")
    const organic = JSON.stringify(await only(["/", "/organic"]))
    assert.ok(organic.includes("777") && !organic.includes("555") && !organic.includes("First blog"))
    const aiOnly = JSON.stringify(await only(["/", "/ai-search"]))
    assert.ok(!aiOnly.includes("777") && aiOnly.includes("555"))
    const none = JSON.stringify(await only(["/"]))
    assert.ok(!none.includes("777") && !none.includes("555") && !none.includes("First blog"))
  })

  await check("a preview shows the owner less and saves nothing", async () => {
    signIn(OWNER)
    const started = await access.startPreview(WS, "Writer", { level: "edit", pages: ["/content"] })
    assert.deepEqual([started.ok, started.href], [true, "/content"])
    assert.equal((await getPageWorkspace("/content")).workspace?.id, WS)
    assert.equal((await getPageWorkspace("/organic")).workspace, null)
    for (const { name, run } of edits) await refused(`preview: ${name}`, run)
    await access.endPreview()
    assert.equal((await getOpenWorkspace()).access.role, "owner")
    // A preview cookie never opens somebody else's workspace.
    signIn(STRANGER)
    jar.set("athena_preview", JSON.stringify({ workspaceId: WS, label: "x", level: "edit", pages: null }))
    jar.set("active_workspace", "shared")
    assert.equal((await getOpenWorkspace()).workspace, null)
    await assert.rejects(requirePageAccess(WS, "/"), /Workspace not found/)
  })

  await check("an editor can make every change, and still none of the owner's", async () => {
    signIn(EDITOR)
    for (const { name, run } of ownerOnly) await refused(`editor: ${name}`, run)
    for (const { name, run } of edits) await works(`editor: ${name}`, run)
    // Asking for "every website" from a shared one marks only that one, in the owner's name.
    const [note] = await db.select().from(schema.annotations)
    assert.deepEqual([note.workspaceId, note.ownerEmail], [WS, OWNER])
  })

  await check("access can change and end at once", async () => {
    signIn(OWNER)
    await works("limit the editor", () => access.changeMember(WS, EDITOR, { level: "view", pages: ["/keywords"] }))
    signIn(EDITOR)
    await refused("the former editor", () => keywords.addTargetKeywords(null, form({ keywords: "late keyword" })))
    assert.equal((await getPageWorkspace("/content")).workspace, null)
    signIn(OWNER)
    await works("remove the editor", () => access.removeMemberAccess(WS, EDITOR))
    signIn(EDITOR)
    assert.equal((await getOpenWorkspace()).workspace, null)
    await assert.rejects(requirePageAccess(WS, "/keywords"), /Workspace not found/)
  })

  await check("archiving closes a workspace to everyone it was shared with", async () => {
    await db.update(schema.workspaces).set({ archivedAt: new Date() }).where(eq(schema.workspaces.id, WS))
    signIn(VIEWER)
    assert.equal((await getOpenWorkspace()).workspace, null)
    await assert.rejects(requirePageAccess(WS, "/"), /Workspace not found/)
    await db.update(schema.workspaces).set({ archivedAt: null }).where(eq(schema.workspaces.id, WS))
  })

  await check("an invite lets someone sign in, but never brings back a removed person", async () => {
    const { isInvited } = await import("../src/db/members")
    const { removeUser } = await import("../src/lib/auth/users")
    const { setSignupOpen } = await import("../src/lib/auth/signup")
    signIn(OWNER)
    await setSignupOpen(false)
    await works("owner invites a new person while sign-up is closed", () => access.inviteMember(WS, "new@example.com", { level: "view", pages: null }))
    assert.equal(await isInvited("NEW@example.com"), true)
    assert.equal(await isInvited("nobody@example.com"), false)
    await access.removeMemberAccess(WS, "new@example.com")
    assert.equal(await isInvited("new@example.com"), false)
    await removeUser(STRANGER)
    await refused("inviting a removed person", () => access.inviteMember(WS, STRANGER, { level: "view", pages: null }))
    // Someone else's workspace can't be a side door while sign-up is closed.
    await db.insert(schema.workspaces).values({ id: "ws_writer", ownerEmail: WRITER, name: "Writer", slug: "writer", domain: "writer.example" })
    signIn(WRITER)
    await refused("a member inviting a new person", () => access.inviteMember("ws_writer", "door@example.com", { level: "view", pages: null }))
    await works("a member inviting someone with an account", () => access.inviteMember("ws_writer", VIEWER, { level: "view", pages: null }))
  })

  await check("deleting a workspace or an account takes its access with it", async () => {
    const { purgeAccount, purgeWorkspace } = await import("../src/db/deleteData")
    await purgeWorkspace("ws_writer")
    assert.equal((await db.select().from(schema.workspaceMembers).where(eq(schema.workspaceMembers.workspaceId, "ws_writer"))).length, 0)
    await purgeAccount(VIEWER)
    assert.equal((await db.select().from(schema.workspaceMembers).where(eq(schema.workspaceMembers.email, VIEWER))).length, 0)
    assert.equal((await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, WS))).length, 1)
  })

  console.log(`\n${checks} access checks passed.`)
}

main().then(() => { hooks.deregister(); process.exit(0) }, (error) => { console.error(error); process.exit(1) })
