
import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "@/lib/router/navigation"
import { RiCalendarLine, RiArrowLeftRightLine } from "@remixicon/react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select"
import { RANGE_PRESETS, formatRange } from "@/lib/dates"
import type { CompareMode } from "@/lib/searchParams"

export function DateRangeFilter({
  preset,
  compareMode,
  range,
  comparison = true,
}: {
  preset: string
  compareMode: CompareMode
  range: { from: string; to: string }
  comparison?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [, startTransition] = React.useTransition()

  const update = React.useCallback(
    (key: string, value: string) => {
      const sp = new URLSearchParams(searchParams.toString())
      sp.set(key, value)
      startTransition(() => router.push(`${pathname}?${sp.toString()}`))
    },
    [pathname, router, searchParams],
  )

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={preset} onValueChange={(v) => update("range", v)}>
        <SelectTrigger className="w-44">
          <span className="flex items-center gap-2">
            <RiCalendarLine className="size-4 text-(--fg-3)" aria-hidden />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(RANGE_PRESETS).map(([key, p]) => (
            <SelectItem key={key} value={key}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {comparison && <Select
        value={compareMode}
        onValueChange={(v) => update("compare", v)}
      >
        <SelectTrigger className="w-52">
          <span className="flex items-center gap-2">
            <RiArrowLeftRightLine className="size-4 text-(--fg-3)" aria-hidden />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="previous">vs. previous period</SelectItem>
          <SelectItem value="year">vs. same period last year</SelectItem>
        </SelectContent>
      </Select>}

      <span className="hidden text-xs tabular-nums text-(--muted-2) lg:inline dark:text-(--muted-2)">
        {formatRange(range)}
      </span>
    </div>
  )
}
