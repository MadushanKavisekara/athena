import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import Link from "@/lib/router/link"
import { RiArrowLeftSLine, RiExternalLinkLine } from "@remixicon/react"
import { requireUser } from "@/lib/auth/access"
import { notFound } from "@/server/request"
import { IssueCard } from "@/components/app/audit/IssueCard"
import { PageTypeIcon } from "@/components/app/audit/PageTypeIcon"
import { bandColor, ScoreRing, Tag } from "@/components/app/audit/visuals"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getPageWorkspace } from "@/lib/workspace"
import { getAuditRun, getDoneKeys } from "@/db/audits"
import { THRESHOLDS } from "@/lib/audit/config"
import { CATEGORIES, resolveIssues, scorePage } from "@/lib/audit/score"
import { sitewidePages, stateOf } from "@/lib/audit/view"
import { pageTitle } from "@/lib/pageTitle"
import { cx } from "@/lib/utils"

const loadAuditPage = createServerFn()
  .validator((input: { runId: string; pageId: string }) => input)
  .handler(async ({ data: { runId, pageId } }) => {
    await requireUser()
    const { workspace } = await getPageWorkspace("/audits")
    if (!workspace) return null

    const [run, done] = await Promise.all([getAuditRun(workspace.id, runId), getDoneKeys(workspace.id)])
    const data = run?.data
    const page = data?.pages.find((p) => p.id === pageId)
    if (!run || !data || !page) notFound()

    const issues = resolveIssues(page, data.sitewide)
    const scores = scorePage(issues)
    const states = issues.map((i) => stateOf(i, done, run.startedAt))
    const swPages = sitewidePages(data)

    return {
      workspaceId: workspace.id,
      runId: run.id,
      site: data.audit.site,
      date: data.audit.date,
      gscRange: data.audit.gscRange ?? null,
      page: {
        path: page.path,
        title: page.title,
        type: page.type,
        meta: page.meta,
        gsc: page.gsc ?? null,
        facts: page.facts,
      },
      scores,
      issues: issues.map((issue, idx) => ({
        issue,
        state: states[idx],
        sitewidePages: issue.sitewide ? swPages[issue.sitewide]?.length : undefined,
        alsoTitle: issue.also ? data.sitewide[issue.also]?.title : undefined,
      })),
    }
  })

export const Route = createFileRoute("/_main/audits/$runId/pages/$pageId")({
  loader: ({ params }) => loadAuditPage({ data: { runId: params.runId, pageId: params.pageId } }),
  head: () => pageTitle("Audit page"),
  pendingComponent: () => <PageSkeleton sections={["cards", "table"]} />,
  component: AuditPageDetail,
})

function AuditPageDetail() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspaceId, runId, site, date, gscRange, page, scores, issues } = data

  const doneCount = issues.filter((i) => i.state === "done").length
  const isSite = page.type === "Site"
  const url = `https://${site}${page.path}`
  const g = page.gsc
  const fmt = (n: number) => n.toLocaleString("en-US")
  let expanded = 0

  return (
    <>
      <Link
        href={`/audits?run=${runId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-(--muted-2) hover:text-(--fg)"
      >
        <RiArrowLeftSLine className="size-4" aria-hidden />
        All pages
      </Link>

      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <PageTypeIcon type={page.type} large />
          <div className="min-w-0">
            <h1 className="truncate text-base font-medium tracking-[-0.01em] text-(--fg)">{page.path}</h1>
            <p className="mt-1 truncate text-xs text-(--muted-2)">{page.title}</p>
          </div>
        </div>
        <ScoreRing value={scores.all} size={64} />
      </div>

      {!isSite && (
        <section className="mb-4 divide-y divide-(--line) card">
          <MetaRow
            label="Meta title"
            value={page.title || <span className="text-(--dim)">None</span>}
            flag={
              <Tag tone={page.title.length && page.title.length <= THRESHOLDS.titleMax ? "good" : "warn"}>
                {page.title.length} chars
              </Tag>
            }
          />
          <MetaRow
            label="Meta description"
            value={page.meta.d || <span className="text-(--dim)">None</span>}
            flag={
              page.meta.generic ? (
                <Tag tone="warn">Homepage default</Tag>
              ) : (
                <Tag tone={page.meta.d.length && page.meta.d.length <= THRESHOLDS.descMax ? "good" : "warn"}>
                  {page.meta.d.length} chars
                </Tag>
              )
            }
          />
          <MetaRow
            label="H1"
            value={
              page.meta.h1.length ? (
                page.meta.h1.map((h, i) => <div key={i}>{h}</div>)
              ) : (
                <span className="text-(--dim)">None</span>
              )
            }
            flag={
              <Tag tone={page.meta.h1.length === 1 ? "good" : "warn"}>
                {page.meta.h1.length === 0 ? "Missing" : page.meta.h1.length === 1 ? "1 H1" : `${page.meta.h1.length} H1s`}
              </Tag>
            }
          />
          <MetaRow
            label="URL"
            value={
              <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
                {url.replace(/^https:\/\//, "")}
                <RiExternalLinkLine className="size-3.5 text-(--dim)" aria-hidden />
              </a>
            }
            flag={<Tag>{page.type}</Tag>}
          />
        </section>
      )}

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {CATEGORIES.map((cat) => {
          const open = issues.filter((i) => i.issue.cat === cat && i.state !== "done").length
          return (
            <div key={cat} className="card p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-(--fg-3)">{cat}</span>
                <span className="text-lg font-medium tabular-nums" style={{ color: bandColor(scores[cat]) }}>
                  {scores[cat]}
                </span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--raised)">
                <div className="h-full rounded-full" style={{ width: `${scores[cat]}%`, background: bandColor(scores[cat]) }} />
              </div>
              <p className="mt-2 text-xs text-(--muted-2)">
                {open ? `${open} open issue${open > 1 ? "s" : ""}` : "No open issues"}
              </p>
            </div>
          )
        })}
      </div>

      {!isSite && (
        <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-(--line) bg-(--line) sm:grid-cols-3 lg:grid-cols-6">
          <Fact label="Clicks" value={g ? fmt(g.c) : "None"} />
          <Fact label="Impressions" value={g ? fmt(g.i) : "None"} />
          <Fact label="Avg position" value={g ? g.p.toFixed(1) : "None"} />
          <Fact label="Pages linking in" value={page.facts.inbound != null ? String(page.facts.inbound) : "None"} />
          <Fact label="Mobile page weight" value={page.facts.weight} />
          <Fact label="Images without alt" value={page.facts.alt} />
        </div>
      )}

      <div className="mb-3 flex items-center gap-3">
        <h2 className="text-sm font-medium text-(--fg)">Issues and actions</h2>
        <div className="h-1.5 max-w-48 flex-1 overflow-hidden rounded-full bg-(--raised)">
          <div
            className="h-full rounded-full bg-[#79b995]"
            style={{ width: `${issues.length ? (doneCount / issues.length) * 100 : 0}%` }}
          />
        </div>
        <span className="text-xs tabular-nums text-(--muted-2)">
          {doneCount} of {issues.length} done
        </span>
      </div>

      <div className="space-y-2">
        {issues.length === 0 && (
          <p className="card p-6 text-center text-sm text-(--muted-2)">
            Nothing to fix on this page.
          </p>
        )}
        {issues.map(({ issue, state, sitewidePages, alsoTitle }) => {
          const open = state !== "done" && expanded < 3
          if (open) expanded++
          return (
            <IssueCard
              key={issue.key}
              issue={issue}
              state={state}
              workspaceId={workspaceId}
              defaultOpen={open}
              sitewideHref={`/audits/${runId}/sitewide`}
              sitewidePages={sitewidePages}
              alsoTitle={alsoTitle}
            />
          )
        })}
      </div>

      <p className={cx("mt-6 text-xs leading-relaxed text-(--muted-2)")}>
        {gscRange
          ? `Clicks, impressions and position: Search Console, ${gscRange}.`
          : "No Search Console data for this audit."}{" "}
        Page weight: mobile lab render of sample pages. Other checks: page crawl, {date}.
      </p>
    </>
  )
}

function MetaRow({ label, value, flag }: { label: string; value: React.ReactNode; flag: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[150px_1fr_auto] sm:items-center sm:gap-4">
      <span className="text-xs text-(--muted-2)">{label}</span>
      <span className="min-w-0 break-words text-sm text-(--fg-2)">{value}</span>
      <span className="justify-self-start sm:justify-self-end">{flag}</span>
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-(--sunken) px-4 py-3">
      <p className="text-base font-medium tabular-nums text-(--fg)">{value}</p>
      <p className="mt-1 text-xs text-(--muted-2)">{label}</p>
    </div>
  )
}
