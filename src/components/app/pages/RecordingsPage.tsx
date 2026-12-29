import * as React from "react"
import { Input } from "@/components/Input"
import { PageHeader } from "@/components/app/PageHeader"
import { EmptyState, Panel } from "@/components/app/Panel"
import { ReplayPlayer } from "@/components/app/visitors/ReplayPlayer"
import { CardTabs, dateTime, duration, Place, VisitorsUnavailable, VisitPath } from "@/components/app/visitors/shared"
import { useRouter, useSearchParams } from "@/lib/router/navigation"
import { cx, focusRing } from "@/lib/utils"
import { flag } from "@/lib/visitors/types"
import type { RecordingsPageData } from "@/routes/_main/recordings"

type Show = "all" | "clicked" | "reached"

export function RecordingsPage({ data }: { data: RecordingsPageData }) {
  const router = useRouter()
  const params = useSearchParams()
  const [show, setShow] = React.useState<Show>("all")
  // A country on the Visitors page opens this page already searched.
  const [query, setQuery] = React.useState(params.get("q") ?? "")
  if (!data) return null
  if (data.state !== "ready") {
    return <><PageHeader title="Recordings" /><VisitorsUnavailable error={data.state === "error" ? data.error : undefined} /></>
  }
  const { filters, settings, recordings, limit, workspaceId, sample } = data
  const q = query.trim().toLowerCase()
  const rows = recordings.filter(({ visit }) => {
    if (show === "clicked" && !visit.click) return false
    if (show === "reached" && !visit.reached) return false
    return !q || [visit.country, visit.channel, visit.device, visit.browser, ...visit.pages.map((page) => page.path)].some((v) => v.toLowerCase().includes(q))
  })
  const wanted = params.get("id")
  // A link from a booking can point at a visit outside this list. It still plays.
  const linked = wanted && /^[\w-]{8,64}$/.test(wanted) ? wanted : null
  const open = linked ?? rows[0]?.sessionId ?? null
  const selected = recordings.find((r) => r.sessionId === open) ?? null
  const choose = (id: string) => {
    const next = new URLSearchParams(params.toString())
    next.set("id", id)
    router.replace(`/recordings?${next}`, { scroll: false })
  }
  const options: { id: Show; label: string }[] = [
    { id: "all", label: "All" },
    ...(settings.action ? [{ id: "clicked", label: "Clicked" } as const] : []),
    ...(settings.goalPage ? [{ id: "reached", label: `Opened ${settings.goalPage}` } as const] : []),
  ]

  return (
    <>
      <PageHeader title="Recordings" filters={filters} comparison={false} />
      {recordings.length === 0 && !linked ? (
        <Panel>
          <EmptyState title="No recordings in this range" description="They appear a few minutes after a visit, once session replay is turned on in PostHog." />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-[300px_minmax(0,1fr)]">
          <Panel
            title="Visits"
            description={recordings.length === limit ? `The latest ${limit}` : undefined}
            bodyClassName="p-0"
            className="order-2 lg:order-1"
            actions={options.length > 1 && <CardTabs label="Show" value={show} onChange={setShow} options={options} />}
          >
            <div className="border-b border-(--line) p-2.5">
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Page, country or source" aria-label="Search recordings" />
            </div>
            {rows.length === 0 ? <p className="px-4 py-6 text-sm text-(--muted-2)">No recordings match.</p> : (
              <ul className="max-h-[420px] divide-y divide-(--ink)/[0.05] overflow-y-auto lg:max-h-[calc(100dvh-260px)]">
                {rows.map(({ sessionId, startedAt, seconds, visit }) => (
                  <li key={sessionId}>
                    <button
                      type="button"
                      onClick={() => choose(sessionId)}
                      aria-current={sessionId === open ? "true" : undefined}
                      className={cx("block w-full px-3.5 py-2.5 text-left", sessionId === open ? "bg-(--accent)/[0.1]" : "hover:bg-(--ink)/[0.03]", focusRing)}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium text-(--fg)">{flag(visit.countryCode)} {visit.country || "Unknown"}</span>
                        <span className="shrink-0 text-xs tabular-nums text-(--muted)">{duration(seconds)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-(--dim)">
                        {dateTime(startedAt, settings.timezone)} · {visit.pages.length} {visit.pages.length === 1 ? "page" : "pages"}{visit.click ? " · Clicked" : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            className="order-1 lg:order-2"
            title={selected ? undefined : "Recording"}
            bodyClassName="p-0 overflow-hidden"
          >
            {open && <ReplayPlayer key={open} workspaceId={workspaceId} sessionId={open} sample={sample} />}
            {selected && (
              <div className="space-y-3 border-t border-(--line) p-4">
                <p className="text-sm text-(--fg-2)">
                  <span className="font-medium text-(--fg)"><Place visit={selected.visit} /></span>
                  {[dateTime(selected.startedAt, settings.timezone), selected.visit.device, selected.visit.browser, selected.visit.channel, `${duration(selected.activeSeconds)} active`].filter(Boolean).map((part) => ` · ${part}`)}
                </p>
                <VisitPath visit={selected.visit} limit={12} />
              </div>
            )}
          </Panel>
        </div>
      )}
    </>
  )
}
