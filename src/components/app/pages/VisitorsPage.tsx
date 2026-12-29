import * as React from "react"
import { PageHeader } from "@/components/app/PageHeader"
import { Panel } from "@/components/app/Panel"
import { KpiCard } from "@/components/app/KpiCard"
import { KpiRow } from "@/components/app/KpiRow"
import { TimeSeriesChart, type Series } from "@/components/app/TimeSeriesChart"
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "@/components/Table"
import { ShareBar } from "@/components/app/ShareBar"
import { BusyHours, Steps } from "@/components/app/visitors/charts"
import { BarRows, CardTabs, share, VisitorsUnavailable } from "@/components/app/visitors/shared"
import { CountriesPanel } from "@/components/app/visitors/WorldMap"
import { formatters } from "@/lib/format"
import { shortComparison } from "@/lib/dates"
import { GOALS } from "@/lib/visitors/goals"
import { type PeopleRow, type SourceTab } from "@/lib/visitors/types"
import type { VisitorsPageData } from "@/routes/_main/visitors"

const TABS: { id: SourceTab; label: string }[] = [
  { id: "channel", label: "Channel" },
  { id: "referrer", label: "Website" },
  { id: "campaign", label: "Campaign" },
  { id: "landing", label: "First page" },
]

export function VisitorsPage({ data }: { data: VisitorsPageData }) {
  if (!data) return null
  if (data.state !== "ready") {
    return <><PageHeader title="Visitors" /><VisitorsUnavailable error={data.state === "error" ? data.error : undefined} /></>
  }
  const { filters, settings, totals, daily, sources, people, results } = data
  const { current, previous } = totals
  const comparedWith = shortComparison(filters.range, filters.compareMode)
  const spark = (key: "visitors" | "clicks" | "reached" | "results") => (daily.length > 1 ? daily.map((d) => d[key]) : undefined)
  const action = settings.action
  const goal = settings.goal && GOALS[settings.goal.kind]
  const search = `range=${filters.preset}`
  const series: Series[] = [
    { key: "visitors", label: "Visitors", color: "blue", axis: "left" },
    ...(goal ? [{ key: "results", label: goal.page, color: "violet", axis: "right", type: "line" } as const] : []),
  ]
  const steps = [
    { label: "Visited the website", value: current.visitors },
    ...(action ? [{ label: `Clicked ${action.label}`, value: current.clickers }] : []),
    ...(settings.goalPage ? [{ label: `Opened ${settings.goalPage}`, value: current.reached }] : []),
    ...(goal ? [{ label: goal.did, value: sources.channel.reduce((sum, row) => sum + row.booked, 0) }] : []),
  ]
  const cards = [
    <KpiCard key="visitors" label="Visitors" value={formatters.number(current.visitors)} current={current.visitors} previous={previous.visitors} format="number" comparedWith={comparedWith} sparkline={spark("visitors")} help="Different people. Someone who comes back counts once." />,
    action
      ? <KpiCard key="clicks" label={`${action.label} clicks`} value={formatters.number(current.clicks)} current={current.clicks} previous={previous.clicks} format="number" comparedWith={comparedWith} sparkline={spark("clicks")} href={`/journeys?${search}`} />
      : <KpiCard key="visits" label="Visits" value={formatters.number(current.visits)} current={current.visits} previous={previous.visits} format="number" comparedWith={comparedWith} />,
    settings.goalPage
      ? <KpiCard key="reached" label={`Opened ${settings.goalPage}`} value={formatters.number(current.reached)} current={current.reached} previous={previous.reached} format="number" comparedWith={comparedWith} sparkline={spark("reached")} />
      : <KpiCard key="views" label="Pages opened" value={formatters.number(current.views)} current={current.views} previous={previous.views} format="number" comparedWith={comparedWith} />,
    goal
      ? <KpiCard key="results" label={goal.page} value={formatters.number(results.current)} current={results.current} previous={results.previous} format="number" comparedWith={comparedWith} sparkline={spark("results")} color="violet" href={`/results?${search}`} />
      : null,
  ].filter(Boolean)

  return (
    <>
      <PageHeader title="Visitors" filters={filters} />
      <KpiRow columns={cards.length === 4 ? 4 : 3}>{cards}</KpiRow>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Visitors each day" description={[filters.spanDays >= 28 && "Smoothed over 7 days.", goal && `${goal.page} have their own scale on the right.`].filter(Boolean).join(" ") || undefined}>
          <TimeSeriesChart data={daily} series={series} format="number" smooth={filters.spanDays >= 28 ? 7 : undefined} height={280} wholeNumbers />
        </Panel>
        <Panel title={steps.length > 1 ? goal ? `From visit to ${goal.one}` : "From visit to click" : "Devices"}>
          {steps.length > 1 ? <Steps steps={steps} /> : <PeopleBars rows={people.devices} />}
        </Panel>
      </div>

      <CountriesPanel className="mt-3.5" rows={people.countries} action={action?.label} search={search} />

      <SourcesPanel sources={sources} action={Boolean(action)} did={goal?.did} />

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="Pages"><PeopleBars rows={people.pages} /></Panel>
        <div className="flex flex-col gap-3.5 md:flex-row xl:col-span-2">
          {steps.length > 1 && <Panel title="Devices" className="flex-1"><PeopleBars rows={people.devices} /></Panel>}
          {settings.contacts.length > 0 && (
            <Panel title="Got in touch another way" className="flex-1">
              <BarRows empty="Nobody yet in this range." rows={settings.contacts.map((c, i) => ({ label: c.label, value: current.contacts[i] ?? 0 }))} />
            </Panel>
          )}
        </div>
      </div>

      <Panel className="mt-3.5" title="Busy hours" description={`When people visit, ${settings.timezone.replaceAll("_", " ")} time.`}>
        <BusyHours cells={people.hours} />
      </Panel>
    </>
  )
}

function PeopleBars({ rows }: { rows: PeopleRow[] }) {
  const total = rows.reduce((sum, row) => sum + row.visitors, 0)
  return <BarRows empty="No visitors in this range." rows={rows.map((row) => ({ label: row.label, value: row.visitors, note: share(row.visitors, total) }))} />
}

function SourcesPanel({ sources, action, did }: { sources: Extract<VisitorsPageData, { state: "ready" }>["sources"]; action: boolean; did?: string }) {
  const [tab, setTab] = React.useState<SourceTab>("channel")
  const rows = sources[tab].slice(0, 12)
  const max = Math.max(1, ...rows.map((row) => row.visits))
  const right = "text-right"
  return (
    <Panel className="mt-3.5" title="Where visits come from" bodyClassName="p-0" actions={<CardTabs label="Group by" value={tab} onChange={setTab} options={TABS} />}>
      {rows.length === 0 ? <p className="px-4 py-6 text-sm text-(--muted-2)">No visits in this range.</p> : (
        <TableRoot>
          <Table className="border-b-0">
            <TableHead>
              <TableRow>
                <TableHeaderCell className="text-xs">{TABS.find((t) => t.id === tab)!.label}</TableHeaderCell>
                <TableHeaderCell className={`${right} text-xs`}>Visits</TableHeaderCell>
                {action && <TableHeaderCell className={`${right} text-xs`}>Clicked</TableHeaderCell>}
                {action && <TableHeaderCell className={`${right} text-xs`}>Click rate</TableHeaderCell>}
                {did && <TableHeaderCell className={`${right} text-xs`}>{did}</TableHeaderCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.label}>
                  <TableCell className="max-w-0 min-w-40 py-3">
                    <div className="truncate text-(--fg-2)" title={row.label}>{row.label}</div>
                    <ShareBar value={row.visits} max={max} className="mt-1" />
                  </TableCell>
                  <TableCell className={`${right} py-3 tabular-nums`}>{formatters.number(row.visits)}</TableCell>
                  {action && <TableCell className={`${right} py-3 tabular-nums`}>{formatters.number(row.clicked)}</TableCell>}
                  {action && <TableCell className={`${right} py-3 tabular-nums text-(--muted-2)`}>{share(row.clicked, row.visits)}</TableCell>}
                  {did && <TableCell className={`${right} py-3 font-medium tabular-nums text-(--fg)`}>{formatters.number(row.booked)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableRoot>
      )}
    </Panel>
  )
}
