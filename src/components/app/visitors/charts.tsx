import { formatters } from "@/lib/format"
import type { HeatCell } from "@/lib/visitors/types"
import { share } from "./shared"

/** Each step from the first visit on, as a bar the size of who is left. */
export function Steps({ steps }: { steps: { label: string; value: number }[] }) {
  const first = Math.max(1, steps[0]?.value ?? 0)
  return (
    <ol className="space-y-4">
      {steps.map((step, i) => (
        <li key={step.label}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-(--fg-2)">{step.label}</span>
            <span className="text-sm font-medium tabular-nums text-(--fg)">{formatters.number(step.value)}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-(--raised)" aria-hidden>
            <div className="h-full rounded-full bg-(--accent)" style={{ width: `${Math.min(1, step.value / first) * 100}%`, minWidth: step.value ? 4 : 0 }} />
          </div>
          {i > 0 && (
            <p className="mt-1 text-xs text-(--dim)">
              {/* People can land on a later page directly, so a step can be bigger than the one above. */}
              {step.value > steps[i - 1].value ? "Some people came straight here" : `${share(step.value, steps[i - 1].value)} of the step above`}
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`

/** Visitors by weekday and hour: the darker the square, the busier. */
export function BusyHours({ cells }: { cells: HeatCell[] }) {
  const max = Math.max(1, ...cells.map((cell) => cell.value))
  const at = new Map(cells.map((cell) => [`${cell.day}-${cell.hour}`, cell.value]))
  const busiest = cells.reduce<HeatCell | null>((top, cell) => (cell.value > (top?.value ?? 0) ? cell : top), null)
  return (
    <div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[460px] grid-cols-[34px_repeat(24,minmax(0,1fr))] gap-[3px]" role="img"
          aria-label={busiest ? `Busiest on ${DAYS[busiest.day - 1]} at ${clock(busiest.hour)}` : "No visits yet"}>
          <span />
          {Array.from({ length: 24 }, (_, hour) => (
            <span key={hour} className="overflow-visible whitespace-nowrap text-[11px] leading-4 text-(--dim)">{hour % 6 === 0 ? clock(hour) : ""}</span>
          ))}
          {DAYS.map((name, i) => [
            <span key={name} className="text-[11px] leading-5 text-(--dim)">{name}</span>,
            ...Array.from({ length: 24 }, (_, hour) => {
              const value = at.get(`${i + 1}-${hour}`) ?? 0
              return (
                <span
                  key={`${name}-${hour}`}
                  title={`${name} ${clock(hour)}: ${formatters.number(value)} ${value === 1 ? "visitor" : "visitors"}`}
                  className="h-5 rounded-[4px]"
                  style={{ background: value ? `color-mix(in srgb, var(--accent) ${Math.round(14 + (value / max) * 86)}%, var(--raised))` : "var(--raised)" }}
                />
              )
            }),
          ])}
        </div>
      </div>
    </div>
  )
}
