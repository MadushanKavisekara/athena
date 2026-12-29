import { EditOnly } from "@/components/app/Access"
import Link from "@/lib/router/link"
import { RiErrorWarningLine, RiStackLine } from "@remixicon/react"
import { PageHeader } from "@/components/app/PageHeader"
import { Panel, EmptyState } from "@/components/app/Panel"
import { KpiRow } from "@/components/app/KpiRow"
import { AuditPagesTable } from "@/components/app/audit/AuditPagesTable"
import {
  AuditProgress,
  AuditSettingsDialog,
  DeleteAuditButton,
  ImportAuditDialog,
  RunAuditButton,
  RunPicker,
} from "@/components/app/audit/AuditControls"
import { bandColor } from "@/components/app/audit/visuals"
import { cx } from "@/lib/utils"

import type { AuditsPageData } from "@/routes/_main/audits/index"

export function AuditsPage({ data }: { data: AuditsPageData }) {
  if (!data) return null
  const { workspaceId, config, picker, running, latestFailedError, report } = data

  const actions = (
    <>
      {picker && <RunPicker active={picker.active} runs={picker.runs} />}
      <EditOnly>
        <ImportAuditDialog workspaceId={workspaceId} />
        <AuditSettingsDialog workspaceId={workspaceId} config={config} />
        <RunAuditButton workspaceId={workspaceId} disabled={Boolean(running)} />
      </EditOnly>
    </>
  )

  return (
    <>
      <PageHeader title="Audits" actions={actions} />

      {running && (
        <AuditProgress
          key={running.id}
          runId={running.id}
          initialStage={running.stage}
          initialProgress={running.progress}
          site={running.site}
        />
      )}

      {latestFailedError && !running && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-(--bad)/25 bg-(--bad)/[0.06] px-4 py-3 text-sm text-(--bad-text)">
          <RiErrorWarningLine className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            The last audit didn&apos;t finish: {latestFailedError}
          </p>
        </div>
      )}

      {!report ? (
        !running && (
          <Panel>
            <EmptyState
              title="No audits yet"
              description={`Every page on ${config.site.replace(/^https?:\/\//, "")} is checked for content, technical and linking problems once a week, automatically. Press Run audit to check now. It takes one to three minutes.`}
            />
          </Panel>
        )
      ) : (
        <AuditReport workspaceId={workspaceId} report={report} />
      )}
    </>
  )
}

function AuditReport({
  workspaceId,
  report,
}: {
  workspaceId: string
  report: NonNullable<NonNullable<AuditsPageData>["report"]>
}) {
  const { runId, origin, site, date, gscRange, view, change, avgDelta, previousLabel } = report

  return (
    <>
      <p className="mb-3 text-xs text-(--muted-2)">
        {site} · {date}
        {origin === "import" && " · imported"}
        {origin === "scheduled" ? " · automatic weekly audit" : " · runs automatically every week"}
      </p>

      <KpiRow>
        <Stat label="Pages audited" value={String(view.pages)} />
        <Stat
          label="Average score"
          value={String(view.avg)}
          color={bandColor(view.avg)}
          note={
            avgDelta != null && previousLabel
              ? `${avgDelta > 0 ? "+" : ""}${avgDelta} since ${previousLabel}`
              : undefined
          }
        />
        <Stat
          label="Critical issues open"
          value={String(view.criticalOpen)}
          color={view.criticalOpen ? "#f97373" : undefined}
        />
        <Stat
          label="Actions left"
          value={String(view.actionsLeft)}
          note={change ? `${change.added} new, ${change.fixed} fixed since the last audit` : undefined}
        />
      </KpiRow>

      {view.sitewideOpen > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 card px-4 py-3">
          <RiStackLine className="size-4 shrink-0 text-(--fg-3)" aria-hidden />
          <p className="min-w-0 flex-1 text-sm text-(--fg-2)">
            <span className="font-medium text-(--fg)">
              {view.sitewideOpen} fixes repeat across pages.
            </span>{" "}
            Doing them once clears {view.sitewideUses} of the {view.openIssues} open issues below.
          </p>
          <Link
            href={`/audits/${runId}/sitewide`}
            className="rounded-md border border-(--raised) px-3 py-1.5 text-xs font-medium text-(--fg) hover:border-(--line-strong) hover:bg-(--ink)/[0.04]"
          >
            See site-wide fixes
          </Link>
        </div>
      )}

      <Panel className="mt-4" title="Pages" bodyClassName="p-0">
        <AuditPagesTable rows={view.rows} runId={runId} />
      </Panel>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-xs leading-relaxed text-(--muted-2)">
          <span className="text-(--fg-3)">How scores work.</span> Each area starts at 100 and loses
          30 per critical, 15 per high, 7 per medium and 3 per low issue. The page score is the
          average of the three. Ticking an issue as done doesn&apos;t change the score; the next
          audit does.{" "}
          {gscRange
            ? `Search data: Search Console, ${gscRange}.`
            : "No Search Console data for this audit."}
        </p>
        <EditOnly><DeleteAuditButton workspaceId={workspaceId} runId={runId} label={date} /></EditOnly>
      </div>
    </>
  )
}

function Stat({
  label,
  value,
  note,
  color,
}: {
  label: string
  value: string
  note?: string
  color?: string
}) {
  return (
    <div className="flex h-full flex-col card p-4">
      <p className="text-sm text-(--muted-2) dark:text-(--fg-3)">{label}</p>
      <p
        className={cx("mt-1 text-2xl font-medium leading-8 tabular-nums tracking-[-0.01em]", !color && "text-(--fg)")}
        style={color ? { color } : undefined}
      >
        {value}
      </p>
      {note && <p className="pt-3 text-[11px] leading-[1.35] text-(--muted-2)">{note}</p>}
    </div>
  )
}
