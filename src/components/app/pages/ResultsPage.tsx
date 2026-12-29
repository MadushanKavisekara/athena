import { useAccess } from "@/components/app/Access"
import { canOpen } from "@/lib/access"
import * as React from "react"
import { RiDownloadLine } from "@remixicon/react"
import Link from "@/lib/router/link"
import { Button } from "@/components/Button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/Dialog"
import { Input } from "@/components/Input"
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "@/components/Table"
import { PageHeader } from "@/components/app/PageHeader"
import { EmptyState, Panel } from "@/components/app/Panel"
import { KpiCard } from "@/components/app/KpiCard"
import { KpiRow } from "@/components/app/KpiRow"
import { BarRows, countBy, dateTime, dayName, money, NeedsSetup, Place, rowLink, share, VisitorsUnavailable, VisitPath } from "@/components/app/visitors/shared"
import { shortComparison } from "@/lib/dates"
import { formatters } from "@/lib/format"
import { GOALS } from "@/lib/visitors/goals"
import type { Result } from "@/lib/visitors/types"
import type { ResultsPageData } from "@/routes/_main/results"

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
const weekday = (day: string) => WEEKDAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]
const groupSize = (n: number) => (n <= 2 ? String(n) : n <= 4 ? "3 to 4" : n <= 6 ? "5 to 6" : "7 or more")
const total = (rows: Result[], key: "value" | "guests") => rows.reduce((sum, row) => sum + row[key], 0)

export function ResultsPage({ data }: { data: ResultsPageData }) {
  const [query, setQuery] = React.useState("")
  const [open, setOpen] = React.useState<Result | null>(null)
  const canWatch = canOpen(useAccess(), "/recordings")
  if (!data) return null
  if (data.state !== "ready") {
    return <><PageHeader title="Results" /><VisitorsUnavailable error={data.state === "error" ? data.error : undefined} /></>
  }
  const { filters, settings, results: { current: rows, previous } } = data
  const goal = settings.goal
  if (!goal) {
    return <><PageHeader title="Results" /><NeedsSetup title="What should this website get people to do?" description="Choose bookings, orders, sales, calls, sign-ups or leads. This page then takes that name and shows each one with the visit behind it." /></>
  }
  const name = GOALS[goal.kind]
  const comparedWith = shortComparison(filters.range, filters.compareMode)
  const figure = (label: string, now: number, then: number, value = formatters.number(now)) =>
    <KpiCard label={label} value={value} current={now} previous={then} format="number" comparedWith={comparedWith} />
  const average = (list: Result[]) => (list.length ? total(list, "value") / list.length : 0)
  const bars = (list: { label: string; value: number }[]) => <BarRows empty={`No ${name.many} in this range.`} rows={list.map((row) => ({ ...row, note: share(row.value, rows.length) }))} />
  const dated = rows.filter((row) => row.date)
  const q = query.trim().toLowerCase()
  const shown = rows.filter((row) => !q || [row.ref, row.item, row.date, row.visit?.country, row.visit?.channel].some((v) => v?.toLowerCase().includes(q)))

  return (
    <>
      <PageHeader
        title={name.page}
        filters={filters}
        actions={rows.length > 0 && <Button variant="secondary" onClick={() => downloadCsv(rows, goal.itemLabel, goal.currency, name)}><RiDownloadLine className="-ml-0.5 mr-1.5 size-4" aria-hidden />Download</Button>}
      />
      <KpiRow columns={goal.value ? 4 : 3}>
        {figure(name.page, rows.length, previous.length)}
        {goal.value && figure("Total value", total(rows, "value"), total(previous, "value"), money(total(rows, "value"), goal.currency))}
        {goal.value && figure(`Average ${name.one}`, average(rows), average(previous), money(average(rows), goal.currency))}
        {goal.guests && figure(name.count, total(rows, "guests"), total(previous, "guests"))}
      </KpiRow>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {goal.item && <Panel title={`${goal.itemLabel} chosen`}>{bars(countBy(rows, (r) => r.item || "Not given"))}</Panel>}
        <Panel title="How they found the website">{bars(countBy(rows, (r) => r.visit?.channel || "Unknown"))}</Panel>
        <Panel title="Country">{bars(countBy(rows, (r) => r.visit?.country || "Unknown"))}</Panel>
        {goal.guests && <Panel title={goal.kind === "bookings" ? "Group size" : name.count}>{bars(countBy(rows.filter((r) => r.guests), (r) => groupSize(r.guests)))}</Panel>}
        {goal.date && <Panel title="Days they choose">{bars(countBy(dated, (r) => weekday(r.date)).sort((a, b) => WEEKDAYS.indexOf(a.label) - WEEKDAYS.indexOf(b.label)))}</Panel>}
        {settings.action && <Panel title="Button they pressed">{bars(countBy(rows, (r) => r.visit?.click?.button || "Unknown"))}</Panel>}
      </div>

      <Panel
        className="mt-3.5"
        title={`All ${name.many}`}
        description={q ? `${shown.length} of ${rows.length} shown.` : "Pick one to see the visit behind it."}
        bodyClassName="p-0"
        actions={rows.length > 5 && <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${name.many}`} aria-label={`Search ${name.many}`} className="w-56" />}
      >
        {shown.length === 0 ? <EmptyState title={rows.length ? `No ${name.many} match that search` : `No ${name.many} in this range`} /> : (
          <TableRoot>
            <Table className="border-b-0">
              <TableHead>
                <TableRow>
                  <TableHeaderCell className="text-xs">Reference</TableHeaderCell>
                  {goal.item && <TableHeaderCell className="text-xs">{goal.itemLabel}</TableHeaderCell>}
                  {goal.date && <TableHeaderCell className="text-xs">For</TableHeaderCell>}
                  {goal.guests && <TableHeaderCell className="text-right text-xs">{name.count}</TableHeaderCell>}
                  <TableHeaderCell className="text-xs">Country</TableHeaderCell>
                  <TableHeaderCell className="text-xs">Came from</TableHeaderCell>
                  <TableHeaderCell className="text-xs">When</TableHeaderCell>
                  {goal.value && <TableHeaderCell className="text-right text-xs">Value</TableHeaderCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.slice(0, 200).map((row) => (
                  <TableRow key={row.ref} className="cursor-pointer hover:bg-(--ink)/[0.03]" onClick={() => setOpen(row)}>
                    <TableCell className="py-3"><button type="button" className="font-medium text-(--fg) hover:underline">{row.ref}</button></TableCell>
                    {goal.item && <TableCell className="py-3">{row.item || "Not given"}</TableCell>}
                    {goal.date && <TableCell className="py-3 tabular-nums">{dayName(row.date)}</TableCell>}
                    {goal.guests && <TableCell className="py-3 text-right tabular-nums">{row.guests || "-"}</TableCell>}
                    <TableCell className="py-3"><Place visit={row.visit} /></TableCell>
                    <TableCell className="py-3">{row.visit?.channel || "Unknown"}</TableCell>
                    <TableCell className="py-3 tabular-nums">{dateTime(row.at, settings.timezone)}</TableCell>
                    {goal.value && <TableCell className="py-3 text-right font-medium tabular-nums text-(--fg)">{money(row.value, goal.currency)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableRoot>
        )}
      </Panel>

      <Dialog open={open !== null} onOpenChange={(value) => !value && setOpen(null)}>
        {open && (
          <DialogContent className="sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>{open.ref}</DialogTitle>
              <DialogDescription>
                {[open.item, open.date && `for ${dayName(open.date)}`, open.guests && `${name.count}: ${open.guests}`, goal.value && money(open.value, goal.currency)].filter(Boolean).join(" · ")}
              </DialogDescription>
            </DialogHeader>
            {open.visit ? (
              <div className="mt-5 space-y-4">
                <div>
                  <p className="mb-2 text-xs text-(--dim)">Pages they opened</p>
                  <VisitPath visit={open.visit} limit={20} />
                </div>
                <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                  {([
                    ["When", dateTime(open.at, settings.timezone)],
                    ["Country", open.visit.country],
                    ["Came from", [open.visit.channel, open.visit.referrer].filter(Boolean).join(", ")],
                    ["Campaign", open.visit.campaign],
                    ["Device", [open.visit.device, open.visit.browser].filter(Boolean).join(", ")],
                    ["Button", open.visit.click && [open.visit.click.button, open.visit.click.page].filter(Boolean).join(" on ")],
                  ] as const).map(([name, value]) => value ? <React.Fragment key={name}><dt className="text-(--muted)">{name}</dt><dd className="min-w-0 break-words text-(--fg-2)">{value}</dd></React.Fragment> : null)}
                </dl>
              </div>
            ) : (
              <p className="mt-5 text-sm text-(--fg-3)">This visit wasn&apos;t counted, so there is nothing more to show. An ad blocker is the usual reason.</p>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-5">
              {open.visit?.recorded && canWatch && <Link className={rowLink} href={`/recordings?range=${filters.preset}&id=${open.visit.sessionId}`}>Watch the visit</Link>}
              {goal.adminUrl && <a className={rowLink} href={goal.adminUrl} target="_blank" rel="noreferrer">See contact details</a>}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}

function downloadCsv(rows: Result[], item: string, currency: string, name: { page: string; count: string }) {
  // A leading = + - or @ would run as a formula in a spreadsheet.
  const cell = (value: unknown) => `"${String(value ?? "").replace(/^(?=[=+\-@])/, "'").replaceAll('"', '""')}"`
  const lines = [
    ["Reference", item, "Date", name.count, `Value (${currency})`, "When", "Country", "Channel", "Referrer", "Campaign", "First page", "Button"],
    ...rows.map((r) => [r.ref, r.item, r.date, r.guests, r.value, new Date(r.at).toISOString(), r.visit?.country, r.visit?.channel, r.visit?.referrer, r.visit?.campaign, r.visit?.landing, r.visit?.click?.button]),
  ].map((line) => line.map(cell).join(","))
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }))
  link.download = `${name.page.toLowerCase()}.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}
