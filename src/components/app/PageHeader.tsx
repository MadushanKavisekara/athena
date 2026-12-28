import { Suspense } from "react"
import { DateRangeFilter } from "./DateRangeFilter"
import type { ResolvedFilters } from "@/lib/searchParams"

export function PageHeader({
  title,
  filters,
  comparison = true,
  actions,
}: {
  title: string
  filters?: ResolvedFilters
  /** Off on pages that show no change against another period. */
  comparison?: boolean
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-3.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0 shrink-0">
        <h1 className="whitespace-nowrap text-xl font-semibold leading-6 tracking-[-0.01em] text-(--fg)">
          {title}
        </h1>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 lg:justify-end">
        {actions}
        {filters && (
          <Suspense fallback={<div className="h-9 w-96" />}>
            <DateRangeFilter
              preset={filters.preset}
              compareMode={filters.compareMode}
              range={filters.range}
              comparison={comparison}
            />
          </Suspense>
        )}
      </div>
    </div>
  )
}
