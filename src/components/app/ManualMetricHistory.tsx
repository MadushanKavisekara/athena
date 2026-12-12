
import * as React from "react"
import { RiDeleteBinLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { removeManualMetric } from "@/actions/metrics"
import type { MetricRow } from "@/db/schema"
import { METRIC_BY_KEY } from "@/lib/constants"
import { StatusMessage, type Status } from "./StatusMessage"

function EntryRow({ entry }: { entry: MetricRow }) {
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, startTransition] = React.useTransition()
  function remove() {
    if (!window.confirm(`Remove ${METRIC_BY_KEY[entry.metricKey]?.label ?? entry.metricKey} for ${entry.date}?`)) return
    startTransition(async () => setStatus(await removeManualMetric(
      entry.workspaceId, entry.channelId, entry.date, entry.metricKey,
    )))
  }

  return (
    <tr className="border-b border-(--line) last:border-0">
      <td className="px-4 py-3 whitespace-nowrap">{entry.date}</td>
      <td className="px-4 py-3">{METRIC_BY_KEY[entry.metricKey]?.label ?? entry.metricKey}</td>
      <td className="px-4 py-3 text-right tabular-nums">{entry.value.toLocaleString()}</td>
      <td className="px-4 py-3">{entry.note || "-"}</td>
      <td className="px-4 py-3 text-right">
        <Button variant="ghost" className="px-2 text-(--bad-text)" aria-label={`Remove ${entry.metricKey} for ${entry.date}`}
          isLoading={pending} onClick={remove}>
          <RiDeleteBinLine className="size-4" aria-hidden />
        </Button>
        <StatusMessage state={status} className="mt-1 justify-end text-xs" />
      </td>
    </tr>
  )
}

export function ManualMetricHistory({ entries }: { entries: MetricRow[] }) {
  if (entries.length === 0) {
    return <p className="p-4 text-sm text-(--fg-3)">No manual daily metrics yet.</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[580px] text-sm text-(--fg-3)">
        <thead className="border-b border-(--line) text-xs">
          <tr>
            <th className="px-4 py-3 text-left font-medium">Date</th>
            <th className="px-4 py-3 text-left font-medium">Metric</th>
            <th className="px-4 py-3 text-right font-medium">Value</th>
            <th className="px-4 py-3 text-left font-medium">Note</th>
            <th className="px-4 py-3 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>{entries.map((entry) => <EntryRow key={entry.id} entry={entry} />)}</tbody>
      </table>
    </div>
  )
}
