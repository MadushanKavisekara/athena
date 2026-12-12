/**
 * Checks the spreadsheet import for target keywords and blogs: column
 * matching, value clean-up, and what gets written.
 *
 *   pnpm test:table-import
 */
import { and, eq } from "drizzle-orm"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import { contentItems, keywords } from "../src/db/schema"
import {
  ensureCustomFields,
  getColumnMemory,
  importContentRows,
  importKeywordRows,
  rememberColumns,
} from "../src/db/tableImport"
import {
  IMPORT_FIELDS,
  TAB_COLUMN,
  combineSheets,
  gridToRows,
  matchColumns,
  mergeCustomFormValues,
  parseRows,
  readValue,
  type Mapping,
} from "../src/lib/tableImport"

const WS = "ws_test_a"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`)
  if (ok) passed++
  else failed++
}

const field = (entity: "keyword" | "content", key: string) =>
  IMPORT_FIELDS[entity].find((f) => f.key === key)!

async function main() {
  await prepareTestDb()

  // Matching column names
  const matches = matchColumns("keyword", ["Keyword", "Prio", "Search Vol", "KD %", "Funnel stage", "Topic"], [], {})
  const target = (h: string) => matches.find((m) => m.header === h)?.target
  check("matches Keyword", JSON.stringify(target("Keyword")) === JSON.stringify({ type: "field", key: "keyword" }))
  check("matches Prio to priority", JSON.stringify(target("Prio")) === JSON.stringify({ type: "field", key: "priority" }))
  check("matches Search Vol to volume", JSON.stringify(target("Search Vol")) === JSON.stringify({ type: "field", key: "volume" }))
  check("matches KD % to difficulty", JSON.stringify(target("KD %")) === JSON.stringify({ type: "field", key: "difficulty" }))
  check("leaves an unknown column for the user", target("Funnel stage") === null)

  const remembered = matchColumns("keyword", ["Funnel stage", "Notes"], [{ id: "cf_1", label: "Stage" }], {
    "funnel stage": "custom:cf_1",
    notes: "skip",
  })
  check("uses a remembered custom field", JSON.stringify(remembered[0].target) === JSON.stringify({ type: "custom", id: "cf_1" }) && remembered[0].via === "memory")
  check("a remembered skip beats the name", remembered[1].target?.type === "skip")
  const stale = matchColumns("keyword", ["Funnel stage"], [], { "funnel stage": "custom:gone" })
  check("ignores memory for a deleted field", stale[0].target === null)
  const once = matchColumns("content", ["Keyword", "Focus keyword"], [], {})
  check("a field is matched to one column only", once[0].target?.type === "field" && once[1].target === null)

  // Values
  check("priority words", JSON.stringify(["HIGH", "p2", "Low priority"].map((v) => readValue(field("keyword", "priority"), v))) ===
    JSON.stringify([{ value: "high" }, { value: "medium" }, { value: "low" }]))
  check("first of several intents", JSON.stringify(readValue(field("keyword", "intent"), "Commercial, Informational")) === JSON.stringify({ value: "commercial" }))
  check("unknown choice is flagged", "error" in readValue(field("keyword", "priority"), "someday"))
  check("numbers with commas", JSON.stringify(readValue(field("keyword", "volume"), "1,900")) === JSON.stringify({ value: 1900 }))
  check("difficulty over 100 is flagged", "error" in readValue(field("keyword", "difficulty"), "140"))
  check("stage words", JSON.stringify(["Draft", "live", "In review"].map((v) => readValue(field("content", "status"), v))) ===
    JSON.stringify([{ value: "writing" }, { value: "published" }, { value: "review" }]))
  check("url without https", JSON.stringify(readValue(field("content", "targetUrl"), "example.com/blog/a")) === JSON.stringify({ value: "https://example.com/blog/a" }))
  check("day-first date", JSON.stringify(readValue(field("content", "plannedPublishDate"), "25/12/2026")) === JSON.stringify({ value: "2026-12-25" }))

  // Planning-sheet numbers
  check("1.6K reads as 1600", JSON.stringify(readValue(field("keyword", "volume"), "1.6K")) === JSON.stringify({ value: 1600 }))
  check("2.3m reads as 2.3 million", JSON.stringify(readValue(field("keyword", "volume"), "2.3m")) === JSON.stringify({ value: 2300000 }))
  check("a coloured marker before KD is ignored", JSON.stringify(readValue(field("keyword", "difficulty"), "🟢 18%")) === JSON.stringify({ value: 18 }))
  check("a stray dot in KD is ignored", JSON.stringify(readValue(field("keyword", "difficulty"), "🟢 28.%")) === JSON.stringify({ value: 28 }))
  check("words are still not a number", "error" in readValue(field("keyword", "volume"), "lots"))

  // Several tabs in one file
  const stacked = combineSheets([
    { name: "Pricing", headers: ["Keyword", "KD"], rows: [{ Keyword: "logo cost", KD: "12" }] },
    { name: "Guides", headers: ["Keyword", "Status"], rows: [{ Keyword: "how to brief", Status: "Done!" }, { Keyword: "brand audit", Status: "" }] },
  ])
  check("stacked tabs lead with the tab name", JSON.stringify(stacked.headers) === JSON.stringify([TAB_COLUMN, "Keyword", "KD", "Status"]))
  check("every row keeps its tab", stacked.rows.length === 3 && stacked.rows[0][TAB_COLUMN] === "Pricing" && stacked.rows[2][TAB_COLUMN] === "Guides")
  check("a column missing in one tab reads as empty", (stacked.rows[0].Status ?? "") === "")
  const tabMatch = matchColumns("keyword", stacked.headers, [], {})
  check("tab name goes into Topic for keywords", JSON.stringify(tabMatch[0].target) === JSON.stringify({ type: "field", key: "cluster" }))
  check("Keyword Type goes into search intent", JSON.stringify(matchColumns("keyword", ["Keyword Type"], [], {})[0].target) === JSON.stringify({ type: "field", key: "intent" }))
  check("tab name waits for a choice on blogs", matchColumns("content", stacked.headers, [], {})[0].target === null)

  const grid = gridToRows([["", ""], ["Keyword", "", "Keyword"], ["a", "x", "b"], ["", "", ""]])
  check("blank and repeated headers get a column letter", JSON.stringify(grid.headers) === JSON.stringify(["Keyword", "Column B", "Keyword (C)"]))
  check("blank rows are dropped", grid.rows.length === 1)

  // Parsing rows
  const mapping: Mapping = {
    Keyword: { type: "field", key: "keyword" },
    Prio: { type: "field", key: "priority" },
    Vol: { type: "field", key: "volume" },
    Stage: { type: "new", label: "Funnel stage" },
    Junk: { type: "skip" },
  }
  const rows = [
    { Keyword: "design subscription", Prio: "high", Vol: "1,900", Stage: "BOFU", Junk: "x" },
    { Keyword: "Design Subscription", Prio: "low", Vol: "", Stage: "", Junk: "" },
    { Keyword: "", Prio: "high", Vol: "10", Stage: "", Junk: "" },
    { Keyword: "logo design", Prio: "urgent-ish", Vol: "n/a", Stage: "TOFU", Junk: "" },
  ]
  const parsed = parseRows("keyword", rows, mapping, (header) => header)
  check("keeps one row per keyword", parsed.rows.length === 2)
  check("counts a row with no keyword", parsed.skippedEmpty === 1)
  check("counts a repeated keyword", parsed.skippedRepeat === 1)
  check("reports an unreadable priority", parsed.problems.some((p) => p.header === "Prio" && p.count === 1))
  check("n/a reads as empty, not a problem", !parsed.problems.some((p) => p.header === "Vol"))
  check("skipped column is not carried", !("Junk" in parsed.rows[0].custom))

  // Custom fields and memory
  const ids = await ensureCustomFields(WS, "keyword", ["Funnel stage", "funnel STAGE", "Owner"])
  check("creates each new field once", ids.size === 2)
  const again = await ensureCustomFields(WS, "keyword", ["Funnel Stage"])
  check("reuses a field with the same name", again.get("funnel stage") === ids.get("funnel stage"))
  const stageId = ids.get("funnel stage")!

  await rememberColumns(WS, "keyword", [{ header: "Funnel  Stage", target: `custom:${stageId}` }])
  await rememberColumns(WS, "keyword", [{ header: "funnel_stage", target: "skip" }])
  const memory = await getColumnMemory(WS, "keyword")
  check("memory is per normalised column name", memory["funnel stage"] === "skip")

  // Writing keywords
  await db.insert(keywords).values({
    id: "kw_existing",
    workspaceId: WS,
    keyword: "logo design",
    isTarget: true,
    priority: "high",
    volume: 500,
    notes: "typed by hand",
    custom: { other: "keep me" },
  })
  const resolved: Mapping = { ...mapping, Stage: { type: "custom", id: stageId } }
  const toWrite = parseRows("keyword", rows, resolved, (_h, t) => (t.type === "custom" ? t.id : null))
  const kwResult = await importKeywordRows(WS, toWrite.rows)
  check("adds new and updates existing", kwResult.added === 1 && kwResult.updated === 1, JSON.stringify(kwResult))

  const [fresh] = await db.select().from(keywords).where(and(eq(keywords.workspaceId, WS), eq(keywords.keyword, "design subscription")))
  check("new keyword is a target with its values", fresh?.isTarget === true && fresh.priority === "high" && fresh.volume === 1900)
  check("new keyword stores the custom value", fresh?.custom[stageId] === "BOFU")
  const [kept] = await db.select().from(keywords).where(eq(keywords.id, "kw_existing"))
  check("empty or unreadable cells keep saved values", kept.priority === "high" && kept.volume === 500 && kept.notes === "typed by hand")
  check("custom values merge", kept.custom.other === "keep me" && kept.custom[stageId] === "TOFU")

  // Writing blogs
  await db.insert(contentItems).values({ id: "content_old", workspaceId: WS, title: "Existing post", status: "planned", sortOrder: 4 })
  const blogMapping: Mapping = {
    Title: { type: "field", key: "title" },
    Keyword: { type: "field", key: "targetKeyword" },
    Stage: { type: "field", key: "status" },
    Published: { type: "field", key: "publishedAt" },
    Blocker: { type: "field", key: "blockedReason" },
  }
  const blogs = parseRows(
    "content",
    [
      { Title: "existing POST", Keyword: "", Stage: "", Published: "", Blocker: "" },
      { Title: "What is a design subscription", Keyword: "Design subscription", Stage: "", Published: "", Blocker: "" },
      { Title: "Brand new idea", Keyword: "brand strategy", Stage: "draft", Published: "", Blocker: "Waiting on quotes" },
      { Title: "Old launch post", Keyword: "", Stage: "", Published: "2026-03-01", Blocker: "" },
    ],
    blogMapping,
    () => null,
  )
  const blogResult = await importContentRows(WS, blogs.rows)
  check("skips a title already on the board", blogResult.skippedExisting === 1 && blogResult.added === 3, JSON.stringify(blogResult))
  check("adds only keywords not on the list", blogResult.keywordsAdded === 1)

  const items = await db.select().from(contentItems).where(eq(contentItems.workspaceId, WS))
  const byTitle = new Map(items.map((i) => [i.title, i]))
  check("no stage means Planned, below existing cards", byTitle.get("What is a design subscription")?.status === "planned" && byTitle.get("What is a design subscription")?.sortOrder === 5)
  check("links to the existing keyword", byTitle.get("What is a design subscription")?.keywordId === fresh.id)
  check("stage words land in the right column", byTitle.get("Brand new idea")?.status === "writing")
  check("a blocker marks the card blocked", byTitle.get("Brand new idea")?.blocked === true)
  check("a published date alone means Published", byTitle.get("Old launch post")?.status === "published" && byTitle.get("Old launch post")?.publishedAt === "2026-03-01")
  const [brand] = await db.select().from(keywords).where(and(eq(keywords.workspaceId, WS), eq(keywords.keyword, "brand strategy")))
  check("new keyword from a blog is a target", brand?.isTarget === true && byTitle.get("Brand new idea")?.keywordId === brand.id)

  // Edit forms
  const form = new FormData()
  form.set("custom:a", " new  value ")
  form.set("custom:b", "")
  form.set("custom:zzz", "not allowed")
  const merged = mergeCustomFormValues(form, { b: "old", c: "untouched" }, new Set(["a", "b", "c"]))
  check("edit form sets, clears and ignores", JSON.stringify(merged) === JSON.stringify({ c: "untouched", a: "new value" }))

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
