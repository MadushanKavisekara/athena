/**
 * Checks target keywords and the writing board rules. Uses its own workspace
 * and removes it before and after the run.
 *
 *   pnpm test:content-board
 */
import { eq } from "drizzle-orm"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import { setSearchConsoleStandIn } from "../src/lib/searchDetail"
import { fakeSearchConsole } from "../src/lib/searchStandIn"
import {
  contentItems,
  keywordRankings,
  keywords,
  workspaces,
} from "../src/db/schema"
import { getContentItems, getContentStatusCounts, nextSortOrder } from "../src/db/outcomes"
import { ensureTargetKeyword, getTargetKeywords } from "../src/db/targets"
import { splitKeywords, targetKeywordsInputSchema } from "../src/lib/keywords"
import { parseNotes, readableUrl } from "../src/lib/noteText"
import { contentChangesSchema, contentInputSchema, contentMoveSchema } from "../src/lib/outcomes"

const WS = "test_ws_content_board"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`)
  if (ok) passed++
  else failed++
}

async function clean() {
  const kws = await db.select({ id: keywords.id }).from(keywords).where(eq(keywords.workspaceId, WS))
  for (const k of kws) await db.delete(keywordRankings).where(eq(keywordRankings.keywordId, k.id))
  await db.delete(contentItems).where(eq(contentItems.workspaceId, WS))
  await db.delete(keywords).where(eq(keywords.workspaceId, WS))
  await db.delete(workspaces).where(eq(workspaces.id, WS))
}

async function main() {
  await prepareTestDb()
  await clean()
  await db.insert(workspaces).values({
    ownerEmail: "fixture@example.com",
    id: WS,
    name: "Board test",
    slug: "board-test-fixture",
    domain: "example.com",
  })

  // Pasting a list
  check(
    "splits a pasted list, dropping blanks and repeats",
    JSON.stringify(splitKeywords("  design  subscription \n\nDesign subscription\nlogo design\r\n")) ===
      JSON.stringify(["design subscription", "logo design"]),
  )
  check(
    "rejects an empty keyword list",
    !targetKeywordsInputSchema.safeParse({ workspaceId: WS, keywords: " \n " }).success,
  )

  // Linking a blog to a keyword
  const first = await ensureTargetKeyword(WS, "Design Subscription")
  const again = await ensureTargetKeyword(WS, "design   subscription")
  check("matches an existing keyword ignoring case and spacing", first === again)

  await db.insert(keywords).values({ id: "test_kw_tracked", workspaceId: WS, keyword: "logo design" })
  const promoted = await ensureTargetKeyword(WS, "logo design")
  const [tracked] = await db.select().from(keywords).where(eq(keywords.id, promoted))
  check("turns a tracked-only keyword into a target", promoted === "test_kw_tracked" && tracked.isTarget)

  // Board ordering and stages
  const base = { workspaceId: WS, createdAt: new Date(), updatedAt: new Date() }
  await db.insert(contentItems).values([
    { ...base, id: "test_c1", title: "One", status: "research", sortOrder: 1, keywordId: first },
    { ...base, id: "test_c2", title: "Two", status: "published", sortOrder: 1, keywordId: first, publishedAt: "2026-01-01" },
    { ...base, id: "test_c3", title: "Three", status: "writing", sortOrder: 2, blocked: true, blockedReason: "Waiting on quotes" },
  ])
  check("places a new card below the column's last card", (await nextSortOrder(WS, "writing")) === 3)
  check("starts an empty column at 1", (await nextSortOrder(WS, "review")) === 1)

  const counts = await getContentStatusCounts(WS)
  check(
    "counts the research stage",
    counts.research === 1 && counts.writing === 1 && counts.published === 1,
    JSON.stringify(counts),
  )

  const items = await getContentItems(WS)
  const one = items.find((i) => i.id === "test_c1")
  check("board items carry the keyword's priority", one?.keywordPriority === "medium")
  check("keeps the blocked reason", items.find((i) => i.id === "test_c3")?.blockedReason === "Waiting on quotes")

  check(
    "accepts the new blog fields",
    contentInputSchema.safeParse({
      workspaceId: WS, title: "T", status: "research", kind: "refresh", blocked: true,
    }).success,
  )
  check(
    "rejects an unknown stage when moving",
    !contentMoveSchema.safeParse({ workspaceId: WS, id: "x", status: "done", orderedIds: ["x"] }).success,
  )

  // Changing one detail at a time in a blog's panel
  check("accepts one changed detail", contentChangesSchema.safeParse({ notes: "New" }).success)
  check("adds nothing that wasn't changed", JSON.stringify(contentChangesSchema.parse({ notes: "New" })) === '{"notes":"New"}')
  check("an empty text clears a link or date", contentChangesSchema.safeParse({ targetUrl: "", plannedPublishDate: "" }).success)
  check("rejects an empty title", !contentChangesSchema.safeParse({ title: " " }).success)
  check("rejects an unsafe link", !contentChangesSchema.safeParse({ targetUrl: "javascript:alert(1)" }).success)
  check(
    "explains a wrong link",
    contentChangesSchema.safeParse({ targetUrl: "https://not a link" }).error?.issues[0]?.message === "Use a complete web address",
  )
  check("rejects anything that isn't a blog detail", !contentChangesSchema.safeParse({ workspaceId: "other" }).success)
  check("holds a full brief", contentChangesSchema.safeParse({ notes: "a".repeat(10_000) }).success && !contentChangesSchema.safeParse({ notes: "a".repeat(10_001) }).success)

  // How notes read
  const notes = (text: string) => JSON.stringify(parseNotes(text))
  const list = (...hrefs: string[]) => ({ kind: "links", hrefs })
  const text = (...parts: unknown[]) => ({ kind: "text", parts })
  check(
    "puts a run of links on their own lines under its label",
    notes("Volume: 1,000 a month. Competitor pages: https://a.com/x ; https://b.com/y") ===
      JSON.stringify([text("Volume: 1,000 a month."), { kind: "heading", text: "Competitor pages" }, list("https://a.com/x", "https://b.com/y")]),
    notes("Volume: 1,000 a month. Competitor pages: https://a.com/x ; https://b.com/y"),
  )
  check(
    "keeps a link inside its sentence",
    notes("See https://a.com/x, then write.") === JSON.stringify([text("See ", { href: "https://a.com/x" }, ", then write.")]),
    notes("See https://a.com/x, then write."),
  )
  check(
    "joins links written one per line",
    notes("Sources:\n- https://a.com/x\n- https://b.com/y") ===
      JSON.stringify([{ kind: "heading", text: "Sources" }, list("https://a.com/x", "https://b.com/y")]),
    notes("Sources:\n- https://a.com/x\n- https://b.com/y"),
  )
  check("keeps line breaks and paragraphs", notes("One\nTwo\n\nThree") === JSON.stringify([text("One", "\n", "Two"), text("Three")]))
  check("keeps text after a list", notes("Pages: https://a.com/x ; https://b.com/y Mention sunset.").endsWith(JSON.stringify(text("Mention sunset.")) + "]"))
  check("never links anything but web addresses", !notes("javascript:alert(1) data:text/html,x").includes("href"))
  check("shows an address without its first part", readableUrl("https://www.a.com/x/") === "a.com/x")

  // Target list: furthest stage wins, Google data matched ignoring case
  // Search Console's answer, instead of asking Google. The last row is too old to count.
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
  setSearchConsoleStandIn(() => fakeSearchConsole([
    { date: daysAgo(10), query: "DESIGN SUBSCRIPTION", clicks: 2, impressions: 100, position: 10 },
    { date: daysAgo(9), query: "design subscription", clicks: 1, impressions: 300, position: 14 },
    { date: daysAgo(70), query: "design subscription", clicks: 50, impressions: 900, position: 1 },
  ]))
  const targets = await getTargetKeywords(WS)
  const ds = targets.find((t) => t.id === first)
  check("shows the furthest-along blog for a keyword", ds?.content?.status === "published" && ds.contentCount === 2)
  check(
    "averages Google position by impressions over the last 28 days",
    ds?.search?.impressions === 400 && Math.abs((ds?.search?.position ?? 0) - 13) < 0.001,
    JSON.stringify(ds?.search),
  )
  check("keywords with no blog show none", targets.find((t) => t.id === promoted)?.content === null)

  await clean()
  console.log(`\n${passed} passed, ${failed} failed`)
  // The database stand-in keeps the process open, so leave explicitly.
  process.exit(failed ? 1 : 0)
}

main().catch(async (error) => {
  console.error(error)
  await clean()
  process.exit(1)
})
