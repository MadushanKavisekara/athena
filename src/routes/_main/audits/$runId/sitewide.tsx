import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import Link from "@/lib/router/link"
import { RiArrowLeftSLine } from "@remixicon/react"
import { requireUser } from "@/lib/auth/access"
import { notFound } from "@/server/request"
import { IssueCard } from "@/components/app/audit/IssueCard"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getPageWorkspace } from "@/lib/workspace"
import { getAuditRun, getDoneKeys } from "@/db/audits"
import { SEVERITY_ORDER } from "@/lib/audit/score"
import { doneState } from "@/lib/audit/done"
import { sitewidePages } from "@/lib/audit/view"
import type { ResolvedIssue } from "@/lib/audit/types"
import { pageTitle } from "@/lib/pageTitle"

const loadSitewideFixes = createServerFn()
  .validator((input: { runId: string }) => input)
  .handler(async ({ data: { runId } }) => {
    await requireUser()
    const { workspace } = await getPageWorkspace("/audits")
    if (!workspace) return null

    const [run, done] = await Promise.all([getAuditRun(workspace.id, runId), getDoneKeys(workspace.id)])
    const data = run?.data
    if (!run || !data) notFound()

    const pagesByFix = sitewidePages(data)
    const keys = Object.keys(data.sitewide).sort(
      (a, b) => SEVERITY_ORDER[data.sitewide[a].sev] - SEVERITY_ORDER[data.sitewide[b].sev],
    )
    let expanded = 0

    const fixes = keys.map((key) => {
      const fix = data.sitewide[key]
      const issue: ResolvedIssue = {
        key: `sw:${key}`,
        id: key,
        sitewide: key,
        sev: fix.sev,
        cat: fix.cat,
        title: fix.title,
        ev: fix.ev,
        note: null,
        steps: fix.steps,
        where: fix.where,
        also: null,
      }
      const state = doneState(done.get(issue.key), run.startedAt)
      const open = state !== "done" && expanded < 2
      if (open) expanded++
      return {
        key,
        issue,
        state,
        defaultOpen: open,
        affected: (pagesByFix[key] ?? []).map((p) => ({
          path: p.path,
          href: `/audits/${run.id}/pages/${p.id}`,
        })),
      }
    })

    return { workspaceId: workspace.id, runId: run.id, fixes }
  })

export const Route = createFileRoute("/_main/audits/$runId/sitewide")({
  loader: ({ params }) => loadSitewideFixes({ data: { runId: params.runId } }),
  head: () => pageTitle("Site-wide fixes"),
  pendingComponent: () => <PageSkeleton sections={["cards", "table"]} />,
  component: SitewideFixesPage,
})

function SitewideFixesPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspaceId, runId, fixes } = data

  return (
    <>
      <Link
        href={`/audits?run=${runId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-(--muted-2) hover:text-(--fg)"
      >
        <RiArrowLeftSLine className="size-4" aria-hidden />
        All pages
      </Link>
      <h1 className="text-base font-medium tracking-[-0.01em] text-(--fg)">Site-wide fixes</h1>
      <p className="mt-1.5 mb-4 max-w-2xl text-sm text-(--muted-2)">
        Each of these sits in a shared component, template or setting. Fix it once and it clears on
        every page listed.
      </p>

      <div className="space-y-2">
        {fixes.map((fix) => (
          <IssueCard
            key={fix.key}
            issue={fix.issue}
            state={fix.state}
            workspaceId={workspaceId}
            defaultOpen={fix.defaultOpen}
            affected={fix.affected}
          />
        ))}
      </div>
    </>
  )
}
