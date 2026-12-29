import { useAccess } from "@/components/app/Access"
import { canOpen } from "@/lib/access"
import * as React from "react"
import Link from "@/lib/router/link"
import { Button } from "@/components/Button"
import { PageHeader } from "@/components/app/PageHeader"
import { EmptyState, Panel } from "@/components/app/Panel"
import { StatCard } from "@/components/app/KpiCard"
import { KpiRow } from "@/components/app/KpiRow"
import { BarRows, countBy, dateTime, duration, NeedsSetup, Place, rowLink, share, VisitorsUnavailable, VisitPath } from "@/components/app/visitors/shared"
import { formatters } from "@/lib/format"
import type { Visit } from "@/lib/visitors/types"
import type { JourneysPageData } from "@/routes/_main/journeys"

const middle = (values: number[]) => (values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : 0)
const before = (visit: Visit) => [...new Set(visit.pages.filter((page) => page.at <= visit.click!.at).map((page) => page.path))]

export function JourneysPage({ data }: { data: JourneysPageData }) {
  const [shown, setShown] = React.useState(20)
  const canWatch = canOpen(useAccess(), "/recordings")
  if (!data) return null
  if (data.state !== "ready") {
    return <><PageHeader title="Journeys" /><VisitorsUnavailable error={data.state === "error" ? data.error : undefined} /></>
  }
  const { filters, settings, limit } = data
  if (!settings.action) {
    return <><PageHeader title="Journeys" /><NeedsSetup title="Which button matters most here?" description="Pick it once, and this page shows what each person read before pressing it and where they went next." /></>
  }
  const label = settings.action.label
  const visits = data.visits.filter((visit) => visit.click)
  const next = (visit: Visit) => visit.pages.find((page) => page.at > visit.click!.at)?.path ?? "Left the website"
  const ratio = (rows: { label: string; value: number }[]) => rows.map((row) => ({ ...row, note: share(row.value, visits.length) }))

  return (
    <>
      <PageHeader title="Journeys" filters={filters} comparison={false} />
      <KpiRow caption={`Visits where someone clicked ${label}${visits.length === limit ? `, the latest ${limit}` : ""}.`}>
        <StatCard label="Visits with a click" value={formatters.number(visits.length)} />
        <StatCard label="Went on to the next step" value={settings.goalPage ? share(visits.filter((v) => v.reached).length, visits.length) : "Not set"} note={settings.goalPage ?? undefined} />
        <StatCard label="Pages read first" value={formatters.number(middle(visits.map((v) => before(v).length)))} note="In a typical visit" />
        <StatCard label="Time before clicking" value={duration(middle(visits.map((v) => Math.max(0, v.click!.at - v.startedAt) / 1000)))} note="In a typical visit" />
      </KpiRow>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        <Panel title="First page"><BarRows empty="No clicks in this range." rows={ratio(countBy(visits, (v) => v.landing || "Unknown"))} /></Panel>
        <Panel title="Read before clicking"><BarRows empty="No clicks in this range." rows={ratio(countBy(visits.flatMap(before), (path) => path))} /></Panel>
        <Panel title="Button they pressed"><BarRows empty="No clicks in this range." rows={ratio(countBy(visits, (v) => v.click!.button || "Not named"))} /></Panel>
        <Panel title="Where they went next"><BarRows empty="No clicks in this range." rows={ratio(countBy(visits, next))} /></Panel>
      </div>

      <Panel className="mt-3.5" title="Each visit" description={`Newest first. The blue page is where they clicked ${label}.`} bodyClassName="p-0">
        {visits.length === 0 ? <EmptyState title={`Nobody clicked ${label} in this range`} /> : (
          <ul className="divide-y divide-(--ink)/[0.05]">
            {visits.slice(0, shown).map((visit) => (
              <li key={visit.sessionId} className="grid gap-2 px-4 py-3 md:grid-cols-[190px_minmax(0,1fr)_auto] md:items-center md:gap-5">
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-(--fg)">{dateTime(visit.click!.at, settings.timezone)}</p>
                  <p className="truncate text-xs text-(--dim)"><Place visit={visit} /> · {visit.channel || "Unknown source"}</p>
                </div>
                <VisitPath visit={visit} />
                {visit.recorded && canWatch ? <Link className={rowLink} href={`/recordings?range=${filters.preset}&id=${visit.sessionId}`}>Watch</Link> : <span className="text-xs text-(--dim)">{visit.recorded ? "" : "Not recorded"}</span>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {shown < visits.length && <Button variant="secondary" className="mt-3.5 w-full" onClick={() => setShown(shown + 20)}>Show more visits</Button>}
    </>
  )
}
