
import { useActionState } from "react"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { saveManualMetric } from "@/actions/metrics"
import { METRICS, CHANNELS } from "@/lib/constants"
import { StatusMessage } from "./StatusMessage"

export function ManualMetricForm({
  workspaceId,
  defaultDate,
}: {
  workspaceId: string
  defaultDate: string
}) {
  const [state, action, pending] = useActionState(saveManualMetric, null)

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="metricKey">Metric</Label>
          <SelectNative id="metricKey" name="metricKey" className="mt-1.5">
            {CHANNELS.map((channel) => (
              <optgroup key={channel.id} label={channel.name}>
                {METRICS.filter((m) => m.channel === channel.id && m.aggregation !== "derived").map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </SelectNative>
        </div>

        <div>
          <Label htmlFor="date">Date</Label>
          <Input
            id="date"
            name="date"
            type="date"
            defaultValue={defaultDate}
            className="mt-1.5"
            required
          />
        </div>

        <div>
          <Label htmlFor="value">Value</Label>
          <Input
            id="value"
            name="value"
            type="number"
            step="any"
            min="0"
            placeholder="0"
            className="mt-1.5"
            required
          />
          <p className="mt-1 text-xs text-(--muted-2) dark:text-(--muted-2)">
            CTR is calculated from clicks and impressions. Enter those two values separately. Average position needs impressions on the same date.
          </p>
        </div>
      </div>

      <div>
        <Label htmlFor="note">Note (optional)</Label>
        <Input
          id="note"
          name="note"
          placeholder="Where this number came from"
          className="mt-1.5"
        />
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Save entry
        </Button>
        <p className="text-xs text-(--muted-2) dark:text-(--muted-2)">
          Manual entries outrank synced data and survive the next sync.
        </p>
      </div>

      <StatusMessage state={state} />
    </form>
  )
}
