import { EditOnly } from "@/components/app/Access"
import Link from "@/lib/router/link"
import { RiErrorWarningLine, RiExternalLinkLine } from "@remixicon/react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/Table"
import { PageHeader } from "@/components/app/PageHeader"
import { Panel, EmptyState } from "@/components/app/Panel"
import { StatCard } from "@/components/app/KpiCard"
import { SegmentedLinks } from "@/components/app/Segmented"
import { CheckPagesButton, IndexProgress } from "@/components/app/IndexControls"
import { displayPath, formatters } from "@/lib/format"
import { cx } from "@/lib/utils"
import { tagSizeClasses } from "@/components/app/tagStyle"

import type { IndexPageView } from "@/db/indexing"
import type { IndexingPageData } from "@/routes/_main/indexing"

type IndexingData = NonNullable<IndexingPageData>

export const FILTERS = [
  { id: "attention", label: "Needs a look" },
  { id: "dropped", label: "Dropped" },
  { id: "indexed", label: "On Google" },
  { id: "all", label: "All" },
] as const
const DOT: Record<IndexPageView["group"], string> = {
  indexed: "bg-(--good)",
  problem: "bg-(--bad)",
  unknown: "bg-(--warn)",
  expected: "bg-(--muted-2)",
  error: "bg-(--warn)",
}

export function IndexingPage({ data }: { data: IndexingPageData }) {
  if (!data) return null
  const {
    workspaceId, domain, ready, running, failedError, pageCount, summary,
    lastChecked, notReached, filter, shown, sitemaps,
  } = data

  return (
    <>
      <PageHeader
        title="Indexing"
        actions={ready && <EditOnly><CheckPagesButton workspaceId={workspaceId} running={Boolean(running)} /></EditOnly>}
      />

      {running && (
        <IndexProgress
          key={running.id}
          runId={running.id}
          initialChecked={running.checked}
          initialTotal={running.total}
        />
      )}

      {failedError && (
        <div className="card mb-4 flex items-start gap-2 px-4 py-3 text-sm text-(--bad-text)">
          <RiErrorWarningLine className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>The last check didn&apos;t finish: {failedError}</p>
        </div>
      )}

      {!ready ? (
        <Panel>
          <EmptyState
            title="Connect Google first"
            description="This page asks Google, page by page, whether each one is in its search results. It uses the same Google connection as Organic Search."
            action={
              <Link href="/settings/integrations?source=gsc" className="text-sm text-(--accent) hover:underline">
                Open Integrations
              </Link>
            }
          />
        </Panel>
      ) : pageCount === 0 ? (
        !running && (
          <Panel>
            <EmptyState
              title="No pages checked yet"
              description={`Every page in your sitemap, and every page that has shown up in search, is checked with Google once a week, automatically. Press Check pages to check now. It takes a few minutes for ${domain}.`}
            />
          </Panel>
        )
      ) : (
        <>
          <p className="mb-3 text-xs text-(--muted-2)">
            {lastChecked}
            {" · "}
            {formatters.number(summary.total)} pages
            {notReached > 0 &&
              ` · ${formatters.number(notReached)} not reached in time, checked first next time`}
            {" · "}
            checked again automatically each week
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="On Google" value={formatters.number(summary.indexed)} />
            <StatCard
              label="Left out"
              value={formatters.number(summary.problem)}
              help="Pages Google hasn't added. Each one says why below."
            />
            <StatCard
              label="Left out on purpose"
              value={formatters.number(summary.expected)}
              help="Redirects and pages pointing to a main version. Usually fine."
            />
            <StatCard
              label="Dropped since last check"
              value={formatters.number(summary.dropped)}
              help="Were on Google before, aren't now."
            />
          </div>

          <SitemapsPanel sitemaps={sitemaps} />

          <Panel
            className="mt-4"
            title="Pages"
            actions={
              <SegmentedLinks
                label="Show pages"
                active={filter}
                options={FILTERS.map((f) => ({
                  id: f.id,
                  label: f.label,
                  href: f.id === "attention" ? "/indexing" : `/indexing?show=${f.id}`,
                }))}
              />
            }
            bodyClassName="p-0"
          >
            {shown.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={filter === "attention" ? "Nothing needs a look" : "No pages here"}
                  description={filter === "attention" ? "Every page checked is on Google or left out on purpose." : undefined}
                />
              </div>
            ) : (
              <PagesTable pages={shown} />
            )}
          </Panel>

          <p className="mt-4 text-xs text-(--muted-2)">
            Google allows about 2,000 page checks a day, so each run checks up to
            300 pages. To ask Google to add a page, open it in Search Console and
            press Request indexing there.
          </p>
        </>
      )}
    </>
  )
}

function SitemapsPanel({ sitemaps }: { sitemaps: IndexingData["sitemaps"] }) {
  if (sitemaps == null) return null
  if (sitemaps.length === 0) {
    return (
      <div className="card mt-4 flex items-start gap-2 px-4 py-3 text-sm text-(--fg-2)">
        <RiErrorWarningLine className="mt-0.5 size-4 shrink-0 text-(--warn-text)" aria-hidden />
        <p>
          Google has no sitemap on file for this site. In Search Console, open
          Sitemaps and submit your sitemap address (usually /sitemap.xml) so
          Google finds new pages faster.
        </p>
      </div>
    )
  }
  return (
    <Panel className="mt-4" title="Sitemaps Google has" bodyClassName="p-0">
      <TableRoot>
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Sitemap</TableHeaderCell>
              <TableHeaderCell className="text-right">Pages listed</TableHeaderCell>
              <TableHeaderCell>Last read by Google</TableHeaderCell>
              <TableHeaderCell>Problems</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sitemaps.map((s) => (
              <TableRow key={s.path}>
                <TableCell className="text-(--fg)">{displayPath(s.path)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {s.submitted != null ? formatters.number(s.submitted) : "-"}
                </TableCell>
                <TableCell>{s.lastRead}</TableCell>
                <TableCell className={s.errors ? "!text-(--bad-text)" : s.warnings ? "!text-(--warn-text)" : ""}>
                  {s.errors
                    ? `${s.errors} error${s.errors === 1 ? "" : "s"}`
                    : s.warnings
                      ? `${s.warnings} warning${s.warnings === 1 ? "" : "s"}`
                      : "None"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableRoot>
    </Panel>
  )
}

function PagesTable({ pages }: { pages: IndexingData["shown"] }) {
  return (
    <TableRoot>
      <Table className="min-w-[860px] table-fixed">
        <TableHead>
          <TableRow>
            <TableHeaderCell className="w-[26%]">Page</TableHeaderCell>
            <TableHeaderCell className="w-[17%]">Google says</TableHeaderCell>
            <TableHeaderCell className="w-[33%]">What to do</TableHeaderCell>
            <TableHeaderCell className="w-[12%] whitespace-normal">Google last visited</TableHeaderCell>
            <TableHeaderCell className="w-[12%]" aria-label="Open in Search Console" />
          </TableRow>
        </TableHead>
        <TableBody>
          {pages.map((p) => (
            <TableRow key={p.url}>
              <TableCell>
                <span className="block truncate text-(--fg)" title={p.url}>
                  {displayPath(p.url)}
                </span>
                <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-(--muted-2)">
                  {p.dropped && <span className="text-(--bad-text)">Dropped {p.dropped}</span>}
                  {!p.inSitemap && p.group !== "expected" && <span>Not in sitemap</span>}
                </span>
              </TableCell>
              <TableCell>
                <span className={cx(tagSizeClasses, "gap-1.5 whitespace-nowrap bg-(--ink)/[0.06] text-(--fg-2)")}>
                  <span className={cx("size-1.5 shrink-0 rounded-full", DOT[p.group])} aria-hidden />
                  {p.label}
                </span>
              </TableCell>
              <TableCell className="whitespace-normal text-xs leading-[1.45] !text-(--muted)">
                {p.advice}
                {p.stale && <span className="block text-(--warn-text)">Latest check failed: {p.error}</span>}
              </TableCell>
              <TableCell className="whitespace-normal text-(--fg-3)">{p.lastVisited}</TableCell>
              <TableCell>
                {p.inspectionLink && (
                  <a
                    href={p.inspectionLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-(--accent) hover:underline"
                  >
                    Search Console
                    <RiExternalLinkLine className="size-3.5" aria-hidden />
                  </a>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  )
}
