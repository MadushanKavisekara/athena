import * as React from "react"
import { RiArrowRightSLine, RiFileList2Line, RiLinksLine, RiShieldStarLine, RiUserFollowLine } from "@remixicon/react"
import { EmptyState, Panel } from "./Panel"
import { KpiCard } from "./KpiCard"
import { KpiRow } from "./KpiRow"
import { ChartKey, TimeSeriesChart, type Series } from "./TimeSeriesChart"
import { DeltaPill } from "./DeltaPill"
import { STATUS_CLASS, statusLabel } from "./ContentTracker"
import Link from "@/lib/router/link"
import { cx, focusRing } from "@/lib/utils"
import { BUCKET_LABEL } from "@/lib/series"
import { shortComparison } from "@/lib/dates"
import { describeChange, displayPath, formatters } from "@/lib/format"
import { AI_SOURCES, type ContentStatus } from "@/lib/constants"
import type { OverviewData } from "@/server/overview"
import { useBrowserCached } from "@/lib/browserCache"
import { loadTopSearches } from "@/actions/searchDetail"

type TopRow = NonNullable<OverviewData["topQueries"]>[number]

/**
 * The Overview's cards, chart and lists. `shared` is the read-only shared
 * view: no links into the app, nothing to click through to.
 */
export function OverviewBody({ data, shared = false }: { data: OverviewData; shared?: boolean }) {
  const {
    filters, totals, chartData, chartLeadIn, bucket, comparison, shareMissing, kpis, annotations,
    publishedCurrent, publishedPrevious, visitsMissing, backlinkNow, backlinkBefore,
    aiBySource, topQueries, topPages, inProgress, boardCount,
  } = data
  const comparedWith = shortComparison(filters.range, filters.compareMode)
  const aiShare = totals.sessions + totals.ai_sessions > 0
    ? totals.ai_sessions / (totals.sessions + totals.ai_sessions)
    : 0

  const link = (href: string) => (shared ? undefined : href)
  // Cards from pages this person can't open are left out, and the rest close up.
  const cards = data.cards ?? { organic: true, ai: true, content: true, backlinks: true }
  const topCards = Number(cards.content) + Number(cards.organic) + 2 * Number(cards.backlinks)
  const series = TRAFFIC_SERIES.filter((s) => (s.key === "clicks" ? cards.organic : cards.ai))
  const topSearches = cards.organic && (topQueries && topPages ? (
    <TopSearchCard queries={topQueries} pages={topPages} />
  ) : (
    <LiveTopSearchCard workspaceId={data.workspaceId} range={data.filters.range} compare={data.filters.compare} />
  ))
  const content = cards.content && <ContentCard items={inProgress} boardCount={boardCount} />
  // Beside the chart sits AI sessions, or the content card in its place.
  const lower = [topSearches, cards.ai || !cards.organic ? content : null].filter(Boolean)

  if (!cards.organic && !cards.ai && !cards.content && !cards.backlinks) {
    return (
      <Panel>
        <EmptyState
          title="Nothing to show here yet"
          description="The Overview fills up from Organic Search, AI Search, Content and Backlinks. None of them is shared with you."
        />
      </Panel>
    )
  }

  return (
    <SharedView.Provider value={shared}>
      {topCards > 0 && <div className={cx("mb-3.5 grid grid-cols-1 gap-3.5", topCards > 1 && "sm:grid-cols-2", topCards === 3 ? "lg:grid-cols-3" : topCards === 4 && "lg:grid-cols-4")}>
        {cards.content && <KpiCard
          label="Published content"
          icon={RiFileList2Line}
          value={formatters.number(publishedCurrent)}
          current={publishedCurrent}
          previous={publishedPrevious}
          format="number"
          comparedWith={comparedWith}
          color="emerald"
          href={link("/content")}
        />}
        {cards.organic && <KpiCard
          label="Visits from search"
          icon={RiUserFollowLine}
          help="Visits that arrived from search results, from Google Analytics or PostHog."
          value={visitsMissing ? "No data" : formatters.number(totals.sessions)}
          current={totals.sessions}
          previous={data.prevTotals.sessions}
          format="number"
          comparedWith={comparedWith}
          note={visitsMissing && !shared ? "Connect Google Analytics or PostHog" : undefined}
          color="emerald"
          href={link(visitsMissing ? "/settings/integrations" : "/organic")}
        />}
        {cards.backlinks && <KpiCard
          label="Domain rating"
          icon={RiShieldStarLine}
          value={backlinkNow?.domainRating?.toFixed(1) ?? "No data"}
          current={backlinkNow?.domainRating ?? 0}
          previous={backlinkBefore?.domainRating ?? 0}
          changeMode="absolute"
          changeFormat={(n) => n.toFixed(1)}
          note={backlinkNow ? `Checked ${formatDay(backlinkNow.date)}` : undefined}
          color="emerald"
          href={link("/backlinks")}
        />}
        {cards.backlinks && <KpiCard
          label="Backlinks"
          icon={RiLinksLine}
          value={
            backlinkNow
              ? formatters.compact(backlinkNow.totalBacklinks)
              : "No data"
          }
          current={backlinkNow?.totalBacklinks ?? 0}
          previous={backlinkBefore?.totalBacklinks ?? 0}
          note={backlinkNow ? `Checked ${formatDay(backlinkNow.date)}` : undefined}
          color="emerald"
          href={link("/backlinks")}
        />}
      </div>}

      {cards.organic && <KpiRow caption={`Each figure compared with ${comparison}`}>
        <KpiCard
          {...kpis.clicks}
          href={link(kpis.clicks.href)}
          comparedWith={comparedWith}
          value={formatters.number(totals.clicks)}
        />
        <KpiCard
          {...kpis.impressions}
          href={link(kpis.impressions.href)}
          comparedWith={comparedWith}
          value={formatters.compact(totals.impressions)}
          format="compact"
        />
        <KpiCard
          {...kpis.ctr}
          href={link(kpis.ctr.href)}
          comparedWith={comparedWith}
          value={formatters.percent(totals.ctr)}
        />
        <KpiCard
          {...kpis.position}
          href={link(kpis.position.href)}
          comparedWith={comparedWith}
          value={formatters.position(totals.position)}
          changeMode="absolute"
          changeFormat={(n) => `${n.toFixed(1)} places`}
        />
      </KpiRow>}

      {(cards.organic || cards.ai) && <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
        <Panel
          className={cards.ai || content ? "lg:col-span-2" : "lg:col-span-3"}
          title="Traffic by channel"
          description={`${BUCKET_LABEL[bucket]}${bucket === "day" ? ", smoothed over 7 days" : ""}.${series.length > 1 ? " Each channel has its own scale." : ""}`}
          actions={<ChartKey series={series} />}
        >
          <TimeSeriesChart
            data={chartData}
            series={series}
            annotations={annotations}
            format="compact"
            smooth={bucket === "day" ? 7 : undefined}
            legend="none"
            leadIn={chartLeadIn}
            height={280}
          />
        </Panel>

        {cards.ai ? (
          <div className="flex flex-col gap-3.5">
            <AiSessionsPanel
              total={totals.ai_sessions}
              kpi={kpis.ai_sessions}
              bySource={aiBySource}
              share={shareMissing ? null : aiShare}
              comparedWith={comparedWith}
            />
          </div>
        ) : content}
      </div>}

      {lower.length > 0 && <div className={cx("mt-3.5 grid grid-cols-1 gap-3.5", lower.length > 1 && "lg:grid-cols-2")}>
        {topSearches}
        {(cards.ai || !cards.organic) && content}
      </div>}
    </SharedView.Provider>
  )
}

/** True inside the read-only share view, where footer links become plain text. */
const SharedView = React.createContext(false)

const TRAFFIC_SERIES: Series[] = [
  { key: "clicks", label: "Organic", color: "blue", axis: "left" },
  { key: "ai_sessions", label: "AI search", color: "violet", axis: "right", type: "line" },
]


/** Top queries or pages, switched in the card's header as on the mockup. */
/**
 * Top searches asked of Google when the card opens, kept in the browser's
 * copy for the day so the next visit shows them at once.
 */
function LiveTopSearchCard({ workspaceId, range, compare }: {
  workspaceId: string
  range: { from: string; to: string }
  compare: { from: string; to: string }
}) {
  const key = `top-searches:${workspaceId}:${range.from}:${range.to}:${compare.from}:${compare.to}`
  const { data, error } = useBrowserCached(key, () => loadTopSearches(workspaceId, range.from, range.to, compare.from, compare.to))
  if (data) return <TopSearchCard queries={data.queries} pages={data.pages} />
  return <TopSearchCard queries={[]} pages={[]} status={error ? "error" : "loading"} />
}

function TopSearchCard({ queries, pages, status }: { queries: TopRow[]; pages: TopRow[]; status?: "loading" | "error" }) {
  const [view, setView] = React.useState<"queries" | "pages">("queries")
  const rows = view === "queries" ? queries : pages
  return (
    <Panel
      title="Top queries"
      description="From Google Search Console"
      bodyClassName="p-0"
      actions={
        <CardTabs
          label="Show"
          value={view}
          onChange={setView}
          options={[{ id: "queries", label: "Queries" }, { id: "pages", label: "Pages" }]}
        />
      }
      footer={<FooterLink href="/organic">See all {view}</FooterLink>}
    >
      {status === "loading" ? (
        <p className="px-4 py-6 text-sm text-(--muted-2)">Loading from Google…</p>
      ) : status === "error" ? (
        <p className="px-4 py-6 text-sm text-(--muted-2)">Google didn't answer. Reload the page to try again.</p>
      ) : rows.length ? (
        <ul className="divide-y divide-(--ink)/[0.05]">
          {rows.map((row) => {
            const dropped = row.positionChange != null && row.positionChange >= 1
            return (
              <li key={row.key} className="flex items-center gap-3 px-3.5 py-[11px]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-(--fg)">
                    {view === "pages" ? displayPath(row.key) : row.key}
                  </span>
                  <span className="block truncate text-xs text-(--dim)">
                    {formatters.compact(row.impressions)} impressions
                  </span>
                </span>
                <span className={cx("shrink-0 text-[13px] tabular-nums", dropped ? "text-(--bad-text)" : "text-(--muted)")}>
                  {dropped
                    ? `Down ${row.positionChange!.toFixed(0)} place${row.positionChange! >= 1.5 ? "s" : ""}`
                    : `${formatters.number(row.clicks)} clicks`}
                </span>
                <span className="min-w-[38px] shrink-0 rounded-[7px] bg-(--raised) px-1.5 py-0.5 text-center text-[12.5px] tabular-nums text-(--fg) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]">
                  #{row.position.toFixed(0)}
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="px-4 py-6 text-sm text-(--muted-2)">No search data in this range yet.</p>
      )}
    </Panel>
  )
}

type ContentRow = { id: string; title: string; status: string; targetKeyword: string | null; blocked: boolean }

/** Pieces not yet published, filtered by stage in the card's header. */
function ContentCard({ items, boardCount }: { items: ContentRow[]; boardCount: number }) {
  const [stage, setStage] = React.useState<"all" | "writing" | "review">("all")
  const rows = items.filter((item) => stage === "all" || item.status === stage).slice(0, 5)
  return (
    <Panel
      title="Content in progress"
      description="From the Content board"
      bodyClassName="p-0"
      actions={
        <CardTabs
          label="Stage"
          value={stage}
          onChange={setStage}
          options={[{ id: "all", label: "All" }, { id: "writing", label: "Writing" }, { id: "review", label: "Review" }]}
        />
      }
      footer={
        <FooterLink href="/content">
          <span className="font-medium tabular-nums text-(--fg)">{boardCount}</span> pieces on the board
        </FooterLink>
      }
    >
      {rows.length ? (
        <ul className="divide-y divide-(--ink)/[0.05]">
          {rows.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3.5 py-[11px]">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-(--fg)">{item.title}</span>
                <span className="block truncate text-xs text-(--dim)">
                  {item.targetKeyword ? `Target: ${item.targetKeyword}` : "No target keyword"}
                </span>
              </span>
              {item.blocked && <span className="shrink-0 text-xs text-(--bad-text)">Blocked</span>}
              <span className={cx("shrink-0 rounded-md px-2 py-0.5 text-xs", STATUS_CLASS[item.status as ContentStatus] ?? STATUS_CLASS.planned)}>
                {statusLabel(item.status)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-sm text-(--muted-2)">Nothing at this stage right now.</p>
      )}
    </Panel>
  )
}

/** The small switch in a card's header (Queries / Pages, All / Writing / Review). */
function CardTabs<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (value: T) => void
  options: { id: T; label: string }[]
}) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-[9px] bg-(--sunken) p-[3px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_6%,transparent)]">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={option.id === value}
          onClick={() => onChange(option.id)}
          className={cx(
            "rounded-[7px] px-2.5 py-1 text-[12.5px]",
            option.id === value
              ? "selected text-(--fg)"
              : "text-(--muted) hover:text-(--fg)",
            focusRing,
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** "7 Dec" from an ISO date. */
function formatDay(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  const shared = React.useContext(SharedView)
  if (shared) return <span className="flex w-full items-center">{children}</span>
  return (
    <Link href={href} className="group flex w-full items-center gap-1.5 hover:text-(--fg)">
      <span className="flex-1">{children}</span>
      <RiArrowRightSLine className="size-4 text-(--dim) group-hover:text-(--fg)" aria-hidden />
    </Link>
  )
}

/** AI sessions, split by assistant, with the share of all search sessions. */
export function AiSessionsPanel({
  total,
  kpi,
  bySource,
  share,
  comparedWith,
}: {
  comparedWith: string
  total: number
  kpi: { current: number; previous: number; missing: number; comparisonMissing: number }
  bySource: { aiSource: string; sessions: number }[]
  share: number | null
}) {
  const change = kpi.missing || kpi.comparisonMissing ? null : describeChange(kpi.current, kpi.previous)
  const sum = bySource.reduce((acc, r) => acc + r.sessions, 0)
  // Four rows at most; the rest are counted together.
  const top = bySource.slice(0, 3)
  const rest = bySource.slice(3).reduce((acc, r) => acc + r.sessions, 0)
  const rows = [
    ...top.map((r, i) => ({ name: AI_SOURCE_NAME[r.aiSource] ?? r.aiSource, sessions: r.sessions, color: AI_SHADES[i] })),
    ...(rest > 0 ? [{ name: "Other", sessions: rest, color: "var(--line-strong)" }] : []),
  ]
  return (
    <Panel
      title="AI sessions"
      description="Visits referred by AI assistants"
      footer={
        <FooterLink href="/ai-search">
          {kpi.comparisonMissing ? (
            "See AI search"
          ) : (
            <>
              <span className="font-medium tabular-nums text-(--fg)">{formatters.number(kpi.previous)}</span> in {comparedWith}
            </>
          )}
        </FooterLink>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-2xl font-medium leading-8 tabular-nums tracking-[-0.01em] text-(--fg)">
          {formatters.number(total)}
        </span>
        {change && !(kpi.current === 0 && kpi.previous === 0) && <DeltaPill change={change} />}
      </div>
      {sum > 0 && (
        <>
          <div className="mt-3 flex h-2 gap-[3px]" aria-hidden>
            {rows.map((r) => (
              <span key={r.name} className="rounded-full" style={{ flex: r.sessions, background: r.color }} />
            ))}
          </div>
          <ul className="mt-3 space-y-1.5">
            {rows.map((r) => (
              <li key={r.name} className="flex items-center gap-2 text-[13px] text-(--fg-2)">
                <span className="size-2 shrink-0 rounded-[2px]" style={{ background: r.color }} aria-hidden />
                <span className="flex-1 truncate">{r.name}</span>
                <span className="font-medium tabular-nums text-(--fg)">{formatters.number(r.sessions)}</span>
                <span className="w-10 text-right tabular-nums text-(--dim)">{formatters.percent(r.sessions / sum, 0)}</span>
              </li>
            ))}
          </ul>
          {share != null && (
            <p className="mt-3 border-t border-(--ink)/[0.05] pt-2.5 text-[13px] text-(--muted)">
              <span className="font-medium tabular-nums text-(--fg)">{formatters.percent(share, 1)}</span> of all search sessions
            </p>
          )}
        </>
      )}
    </Panel>
  )
}

/** The chart's AI violet for the biggest assistant, then other vibrant hues. */
const AI_SHADES = ["var(--chart-2)", "var(--chart-3)", "var(--chart-4)"]
const AI_SOURCE_NAME: Record<string, string> = Object.fromEntries(AI_SOURCES.map((s) => [s.id, s.name]))
