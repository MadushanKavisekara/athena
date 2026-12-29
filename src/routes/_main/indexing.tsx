import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getPageWorkspace } from "@/lib/workspace"
import { hasStoredGoogleCredential } from "@/lib/google/credentials"
import {
  getIndexPages,
  getLatestIndexRun,
  getLatestSitemaps,
  getRunningIndexRun,
  summarizeIndex,
} from "@/db/indexing"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { FILTERS, IndexingPage } from "@/components/app/pages/IndexingPage"

type Filter = (typeof FILTERS)[number]["id"]

// Dates are written out on the server so the page reads the same in every
// time zone.
const shortDate = (value: string | Date | null) => {
  if (!value) return "Never"
  const d = typeof value === "string" ? new Date(value) : value
  return Number.isNaN(d.getTime())
    ? "Never"
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

const loadIndexing = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const { workspace } = await getPageWorkspace("/indexing")
    if (!workspace) return null

    const [connected, running, latest, pages, sitemapRun] = await Promise.all([
      hasStoredGoogleCredential(workspace.id),
      getRunningIndexRun(workspace.id),
      getLatestIndexRun(workspace.id),
      getIndexPages(workspace.id),
      getLatestSitemaps(workspace.id),
    ])
    const ready = connected && Boolean(workspace.gscProperty)
    const summary = summarizeIndex(pages)

    const requested = FILTERS.find((f) => f.id === params.show)?.id
    const filter: Filter = requested ?? (summary.problem + summary.unchecked + summary.dropped > 0 ? "attention" : "all")
    const shown = pages.filter((p) =>
      filter === "all"
        ? true
        : filter === "indexed"
          ? p.group === "indexed"
          : filter === "dropped"
            ? Boolean(p.droppedAt)
            : p.group === "problem" || p.group === "unknown" || p.group === "error" || Boolean(p.droppedAt),
    )

    const failed = latest?.status === "error" && !running ? latest : null
    const sitemaps = sitemapRun?.sitemaps ?? null

    return {
      workspaceId: workspace.id,
      domain: workspace.domain,
      ready,
      running: running
        ? { id: running.id, checked: running.checked, total: running.total }
        : null,
      failedError: failed ? (failed.error ?? "something went wrong") : null,
      pageCount: pages.length,
      summary,
      lastChecked: latest?.finishedAt ? `Last checked ${shortDate(latest.finishedAt)}` : "Checking now",
      notReached:
        latest?.status === "done" && latest.checked < latest.total
          ? latest.total - latest.checked
          : 0,
      filter,
      shown: shown.map((p) => ({
        url: p.url,
        group: p.group,
        label: p.label,
        advice: p.advice,
        stale: p.stale,
        error: p.error,
        inSitemap: p.inSitemap,
        dropped: p.droppedAt ? shortDate(p.droppedAt) : null,
        lastVisited: shortDate(p.lastCrawlTime),
        inspectionLink: p.inspectionLink,
      })),
      sitemaps: sitemaps?.map((s) => ({
        path: s.path,
        submitted: s.submitted,
        lastRead: s.isPending ? "Waiting for Google" : shortDate(s.lastDownloaded),
        errors: s.errors,
        warnings: s.warnings,
      })) ?? null,
    }
  })

export type IndexingPageData = Awaited<ReturnType<typeof loadIndexing>>

export const Route = createFileRoute("/_main/indexing")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadIndexing({ data: deps }),
  head: () => pageTitle("Indexing"),
  pendingComponent: () => <PageSkeleton title="Indexing" sections={["kpis", "table"]} />,
  component: IndexingPageRoute,
})

function IndexingPageRoute() {
  return <IndexingPage data={Route.useLoaderData()} />
}
