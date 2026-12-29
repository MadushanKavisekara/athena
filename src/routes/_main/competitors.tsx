import { EditOnly } from "@/components/app/Access"
import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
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
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { Panel, EmptyState } from "@/components/app/Panel"
import { SegmentedLinks } from "@/components/app/Segmented"
import { DeltaPill } from "@/components/app/DeltaPill"
import {
  AddCompetitorDialog,
  AddTargetButton,
  RemoveCompetitorButton,
  UploadPositionsDialog,
} from "@/components/app/CompetitorControls"
import { getPageWorkspace } from "@/lib/workspace"
import {
  getCompetitorCards,
  getKeywordComparison,
  getOwnSummary,
  type ComparisonRow,
  type CompetitorCard,
} from "@/db/competitors"
import { describeChange, formatters } from "@/lib/format"
import { toISO } from "@/lib/dates"
import { cx } from "@/lib/utils"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

const VIEWS = [
  { id: "gap", label: "They rank, you don't" },
  { id: "behind", label: "They're ahead" },
  { id: "ahead", label: "You're ahead" },
  { id: "all", label: "All" },
] as const
type View = (typeof VIEWS)[number]["id"]

const ROW_LIMIT = 150

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })

const loadCompetitors = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const { workspace } = await getPageWorkspace("/competitors")
    if (!workspace) return null

    const [[cards, rows], own] = await Promise.all([
      getCompetitorCards(workspace.id).then(async (found) => [found, await getKeywordComparison(workspace.id, found)] as const),
      getOwnSummary(workspace.id),
    ])

    const counts = Object.fromEntries(
      VIEWS.map((v) => [v.id, v.id === "all" ? rows.length : rows.filter((r) => r.status === v.id).length]),
    ) as Record<View, number>
    // With no tab chosen, open the first one that has keywords in it.
    const view: View =
      VIEWS.find((v) => v.id === params.view)?.id ?? VIEWS.find((v) => counts[v.id] > 0)?.id ?? "gap"
    const shown = (view === "all" ? rows : rows.filter((r) => r.status === view)).slice(0, ROW_LIMIT)

    return {
      workspace: { id: workspace.id, domain: workspace.domain },
      cards,
      own,
      view,
      counts,
      shown,
      totalRows: rows.length,
      defaultDate: toISO(new Date()),
    }
  })

export const Route = createFileRoute("/_main/competitors")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadCompetitors({ data: deps }),
  head: () => pageTitle("Competitors"),
  pendingComponent: () => <PageSkeleton title="Competitors" sections={["cards", "table"]} />,
  component: CompetitorsPage,
})

function CompetitorsPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspace, cards, own, view, counts, shown, totalRows, defaultDate } = data
  const withData = cards.filter((c) => c.latest)

  return (
    <>
      <PageHeader
        title="Competitors"
        actions={
          <EditOnly>
            <AddCompetitorDialog workspaceId={workspace.id} />
            {cards.length > 0 && (
              <UploadPositionsDialog
                workspaceId={workspace.id}
                ownDomain={workspace.domain}
                competitors={cards.map((c) => ({ id: c.id, domain: c.domain }))}
                defaultDate={defaultDate}
              />
            )}
          </EditOnly>
        }
      />

      {cards.length === 0 ? (
        <Panel>
          <EmptyState
            title="Add your first competitor"
            description="Add the websites you compete with, then upload each one's Semrush Positions file. You'll see which searches they rank for that you don't."
          />
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <OwnCard domain={workspace.domain} summary={own} />
            {cards.map((card) => (
              <CompetitorSummary key={card.id} workspaceId={workspace.id} card={card} />
            ))}
          </div>

          <Panel
            className="mt-4"
            title="Keywords compared"
            description={
              withData.length
                ? "Every search in your competitors' latest files, with your position beside theirs. Biggest searches first."
                : "Upload a competitor's Semrush file to compare keywords."
            }
            actions={
              withData.length > 0 && (
                <SegmentedLinks
                  label="Which keywords"
                  active={view}
                  options={VIEWS.map((v) => ({
                    id: v.id,
                    label: `${v.label} (${formatters.number(counts[v.id])})`,
                    href: `/competitors?view=${v.id}`,
                  }))}
                />
              )
            }
            bodyClassName="p-0"
          >
            {withData.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="No Semrush files yet"
                  description="Press Upload Semrush file. In Semrush, open Organic Research, type the competitor's website, go to Positions, then Export as CSV."
                />
              </div>
            ) : shown.length === 0 ? (
              <div className="p-4">
                <EmptyState title="No keywords here" />
              </div>
            ) : (
              <ComparisonTable workspaceId={workspace.id} rows={shown} competitors={withData} />
            )}
          </Panel>

          {withData.length > 0 && (
            <p className="mt-4 text-xs text-(--muted-2)">
              Your positions come from your own Semrush file or ones you typed in
              on Keywords. Where neither covers a search, the app uses your
              Search Console average for the last 28 days, marked GSC. Semrush
              traffic is its own estimate, not your analytics.
              {totalRows > ROW_LIMIT && ` Showing the top ${ROW_LIMIT} by search volume.`}
            </p>
          )}
        </>
      )}
    </>
  )
}

function OwnCard({
  domain,
  summary,
}: {
  domain: string
  summary: Awaited<ReturnType<typeof getOwnSummary>>
}) {
  return (
    <section className="shell flex flex-col">
      <div className="px-3 pt-2.5 pb-3">
        <p className="truncate text-sm font-medium text-(--fg)">{domain}</p>
        <p className="text-xs text-(--muted-2)">Your site</p>
      </div>
      <div className="panel flex-1 p-4">
        {summary ? (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Stat label="Keywords ranked" value={formatters.number(summary.keywordsCount)} />
            <Stat label="In the top 10" value={formatters.number(summary.topTen)} />
          </dl>
        ) : (
          <p className="text-xs leading-relaxed text-(--fg-3)">
            Upload your own Semrush file too, so both sides are measured the same
            way. Until then, your side uses Search Console.
          </p>
        )}
      </div>
      {summary && <p className="px-3 pt-2.5 pb-1.5 text-[13px] text-(--muted)">Semrush file from {shortDate(summary.date)}</p>}
    </section>
  )
}

function CompetitorSummary({ workspaceId, card }: { workspaceId: string; card: CompetitorCard }) {
  const { latest, previous } = card
  const trafficChange =
    latest?.traffic != null && previous?.traffic != null
      ? describeChange(latest.traffic, previous.traffic)
      : null
  return (
    // Two layers like every card: the competitor's name and the date of its
    // Semrush file on the shell, the numbers on the panel.
    <section className="shell flex flex-col">
      <div className="flex items-start justify-between gap-2 px-3 pt-2.5 pb-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-(--fg)">{card.name}</p>
          {card.name !== card.domain && <p className="truncate text-xs text-(--muted-2)">{card.domain}</p>}
        </div>
        <EditOnly><RemoveCompetitorButton workspaceId={workspaceId} competitorId={card.id} domain={card.domain} /></EditOnly>
      </div>
      <div className="panel flex-1 p-4">
        {latest ? (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Stat label="Keywords ranked" value={formatters.number(latest.keywordsCount)} />
            <Stat label="In the top 10" value={formatters.number(card.topTen)} />
            {latest.traffic != null && (
              <Stat
                label="Est. monthly visits"
                value={formatters.compact(latest.traffic)}
                extra={trafficChange && <DeltaPill change={trafficChange} />}
              />
            )}
            {card.authority && (
              <Stat
                label="Authority Score"
                value={formatters.number(card.authority.authorityScore ?? 0)}
                extra={card.authority.referringDomains != null && (
                  <span className="text-xs text-(--muted-2)">
                    {formatters.compact(card.authority.referringDomains)} linking sites
                  </span>
                )}
              />
            )}
          </dl>
        ) : (
          <p className="text-xs text-(--fg-3)">No Semrush file yet. Use Upload Semrush file.</p>
        )}
        {card.aiMentions > 0 && (
          <p className="mt-3 text-xs text-(--warn-text)">
            Cited by AI instead of you in {card.aiMentions} of your citation checks
          </p>
        )}
      </div>
      {latest && (
        <p className="px-3 pt-2.5 pb-1.5 text-[13px] text-(--muted)">
          Semrush file from {shortDate(latest.date)}
          {previous && `, compared with ${shortDate(previous.date)}`}
        </p>
      )}
    </section>
  )
}

function Stat({ label, value, extra }: { label: string; value: string; extra?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-(--muted-2)">{label}</dt>
      <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-base font-medium tabular-nums text-(--fg)">
        {value}
        {extra}
      </dd>
    </div>
  )
}

function positionTone(mine: number | null, theirs: number | null) {
  if (theirs == null) return "text-(--dim)"
  if (mine == null || theirs < mine) return "text-(--bad-text)"
  return "text-(--fg-2)"
}

function ComparisonTable({
  workspaceId,
  rows,
  competitors,
}: {
  workspaceId: string
  rows: ComparisonRow[]
  competitors: CompetitorCard[]
}) {
  return (
    <TableRoot>
      <Table className="min-w-[640px]">
        <TableHead>
          <TableRow>
            <TableHeaderCell className="w-[32%]">Keyword</TableHeaderCell>
            <TableHeaderCell className="text-right">Searches / mo</TableHeaderCell>
            <TableHeaderCell className="text-right">You</TableHeaderCell>
            {competitors.map((c) => (
              <TableHeaderCell key={c.id} className="max-w-[9rem] truncate text-right" title={c.domain}>
                {c.name}
              </TableHeaderCell>
            ))}
            <TableHeaderCell className="text-right" aria-label="Action" />
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => {
            const mine = r.you && r.you.position <= 100 ? r.you.position : null
            return (
              <TableRow key={r.keyword}>
                <TableCell className="max-w-0">
                  <span className="block truncate text-(--fg)" title={r.keyword}>{r.keyword}</span>
                  {r.intent && <span className="text-xs text-(--muted-2)">{r.intent}</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums text-(--fg-3)">
                  {r.volume != null ? formatters.number(r.volume) : "-"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {mine != null ? (
                    <span className="text-(--fg)">
                      {r.you!.source === "gsc" ? mine.toFixed(1) : Math.round(mine)}
                      {r.you!.source === "gsc" && (
                        <span className="ml-1 text-[10px] text-(--muted-2)" title="Search Console average, last 28 days">GSC</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-(--dim)">-</span>
                  )}
                </TableCell>
                {competitors.map((c) => {
                  const theirs = r.rivals[c.id] ?? null
                  return (
                    <TableCell key={c.id} className={cx("text-right tabular-nums", positionTone(mine, theirs))}>
                      {theirs != null ? Math.round(theirs) : "-"}
                    </TableCell>
                  )
                })}
                <TableCell className="text-right">
                  {(r.status === "gap" || r.status === "behind" || r.isTarget) && (
                    <EditOnly pages={["/competitors", "/keywords"]}>
                      <AddTargetButton
                        workspaceId={workspaceId}
                        keyword={r.keyword}
                        volume={r.volume}
                        difficulty={r.difficulty}
                        isTarget={r.isTarget}
                      />
                    </EditOnly>
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableRoot>
  )
}
