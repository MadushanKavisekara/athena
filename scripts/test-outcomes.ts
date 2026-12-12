/**
 * Checks the content rules with records outside the seed range.
 * The script removes its fixtures before and after the run.
 *
 *   pnpm test:outcomes
 */
import { inArray } from "drizzle-orm"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import {
  contentItems,
  workspaces,
} from "../src/db/schema"
import {
  getContentItems,
  getContentStatusCounts,
  getContentSummary,
} from "../src/db/outcomes"
import {
  contentInputSchema,
  resolvePublishedAt,
} from "../src/lib/outcomes"

const CURRENT = { from: "2019-01-01", to: "2019-01-10" }
const PREVIOUS = { from: "2018-12-20", to: "2018-12-31" }
const CONTENT_IDS = [
  "test_content_current_1",
  "test_content_current_2",
  "test_content_previous",
  "test_content_planned",
  "test_content_writing",
  "test_content_review",
  "test_content_other_workspace",
]

let passed = 0
let failed = 0

function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`)
  if (ok) passed++
  else failed++
}

async function clean() {
  await db.delete(contentItems).where(inArray(contentItems.id, CONTENT_IDS))
}

async function main() {
  await prepareTestDb()
  const workspaceRows = await db.select().from(workspaces).limit(2)
  if (workspaceRows.length < 2) {
    console.error("Two workspaces are required. Run `pnpm db:seed` first.")
    process.exit(1)
  }
  const [workspace, otherWorkspace] = workspaceRows

  await clean()
  try {
    const [
      contentBaselineCurrent,
      contentBaselinePrevious,
      contentStatusBaseline,
    ] =
      await Promise.all([
        getContentSummary(workspace.id, CURRENT),
        getContentSummary(workspace.id, PREVIOUS),
        getContentStatusCounts(workspace.id),
      ])

    await db.insert(contentItems).values([
      {
        id: CONTENT_IDS[0],
        workspaceId: workspace.id,
        title: "Current one",
        status: "published",
        publishedAt: "2019-01-03",
      },
      {
        id: CONTENT_IDS[1],
        workspaceId: workspace.id,
        title: "Current two",
        status: "published",
        publishedAt: "2019-01-09",
      },
      {
        id: CONTENT_IDS[2],
        workspaceId: workspace.id,
        title: "Previous",
        status: "published",
        publishedAt: "2018-12-28",
      },
      {
        id: CONTENT_IDS[3],
        workspaceId: workspace.id,
        title: "Planned",
        status: "planned",
      },
      {
        id: CONTENT_IDS[4],
        workspaceId: workspace.id,
        title: "Writing",
        status: "writing",
      },
      {
        id: CONTENT_IDS[5],
        workspaceId: workspace.id,
        title: "Review",
        status: "review",
      },
      {
        id: CONTENT_IDS[6],
        workspaceId: otherWorkspace.id,
        title: "Other workspace",
        status: "published",
        publishedAt: "2019-01-05",
      },
    ])


    const [contentCurrent, contentPrevious, contentRows, contentStatusCounts] =
      await Promise.all([
        getContentSummary(workspace.id, CURRENT),
        getContentSummary(workspace.id, PREVIOUS),
        getContentItems(workspace.id),
        getContentStatusCounts(workspace.id),
      ])
    check(
      "counts current published blogs",
      contentCurrent.published === contentBaselineCurrent.published + 2,
    )
    check(
      "counts previous published blogs",
      contentPrevious.published === contentBaselinePrevious.published + 1,
    )
    check(
      "counts the live content pipeline",
      contentCurrent.pipeline.planned ===
        contentBaselineCurrent.pipeline.planned + 1 &&
        contentCurrent.pipeline.writing ===
          contentBaselineCurrent.pipeline.writing + 1 &&
        contentCurrent.pipeline.review ===
          contentBaselineCurrent.pipeline.review + 1,
      JSON.stringify(contentCurrent.pipeline),
    )
    check(
      "counts every live content status for connected screens",
      contentStatusCounts.published === contentStatusBaseline.published + 3 &&
        contentStatusCounts.planned === contentStatusBaseline.planned + 1 &&
        contentStatusCounts.writing === contentStatusBaseline.writing + 1 &&
        contentStatusCounts.review === contentStatusBaseline.review + 1,
      JSON.stringify(contentStatusCounts),
    )
    check(
      "keeps content inside its workspace",
      !contentRows.some((row) => row.workspaceId === otherWorkspace.id),
    )

    check(
      "rejects an invalid content status",
      !contentInputSchema.safeParse({
        workspaceId: workspace.id,
        title: "Bad status",
        status: "approved",
      }).success,
    )
    check(
      "defaults the first published date",
      resolvePublishedAt({ status: "published", today: "2019-01-10" }) ===
        "2019-01-10",
    )
    check(
      "preserves an existing published date",
      resolvePublishedAt({
        status: "published",
        existing: "2019-01-03",
        today: "2019-01-10",
      }) === "2019-01-03",
    )
    check(
      "clears the published date when work returns to production",
      resolvePublishedAt({
        status: "review",
        existing: "2019-01-03",
        today: "2019-01-10",
      }) === null,
    )
  } finally {
    await clean()
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
