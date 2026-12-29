
import { useState, useTransition } from "react"
import { useRouter, usePathname, useSearchParams } from "@/lib/router/navigation"
import { SelectNative } from "@/components/SelectNative"
import { Input } from "@/components/Input"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/Dialog"
import { RiEqualizerLine, RiRefreshLine, RiCloseLine } from "@remixicon/react"
import { clearBrowserCache } from "@/lib/browserCache"
import { PerformanceMenu } from "./PerformanceMenu"
import {
  refreshPerformance,
  performanceAppearances,
} from "@/actions/performance"
import { focusRing, cx } from "@/lib/utils"
import { Button } from "@/components/Button"
import { RANGE_PRESETS, formatRange } from "@/lib/dates"
import {
  SEARCH_TYPES,
  DIMENSIONS,
  MATCH_OPERATORS,
  PERFORMANCE_PARAMS,
  type PerformanceFilters as Filters,
} from "@/lib/performanceFilters"

const FILTER_NAMES: Record<string, string> = {
  query: "Query",
  page: "Page",
  country: "Country",
  device: "Device",
  searchAppearance: "Appearance",
}
const labelClass = "flex min-w-0 flex-col gap-1.5 text-xs text-(--fg-3)"
type Option = { value: string; label: string }
export function PerformanceFilters({
  filters,
  countries,
  appearances: initialAppearances,
  workspaceId,
}: {
  filters: Filters
  workspaceId: string
  countries: Option[]
  appearances: Option[]
}) {
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [appearances, setAppearances] = useState(initialAppearances)
  const [loadingAppearances, setLoadingAppearances] = useState(false)
  const [preset, setPreset] = useState(filters.preset)
  const [compare, setCompare] = useState(filters.compare)
  const [engine, setEngine] = useState(filters.engine)
  const [dimension, setDimension] = useState(filters.compareDimension)
  const google = engine === "google"
  const value = (key: string) => params.get(key) ?? ""
  const navigate = (sp: URLSearchParams) =>
    startTransition(() => router.push(`${pathname}?${sp}`, { scroll: false }))
  const remove = (key: string) => {
    const sp = new URLSearchParams(params.toString())
    sp.delete(key)
    if (key === "query" || key === "page") sp.delete(`${key}Op`)
    navigate(sp)
  }
  const choices =
    dimension === "country"
      ? countries
      : dimension === "device"
        ? [
            { value: "MOBILE", label: "Mobile" },
            { value: "DESKTOP", label: "Desktop" },
            { value: "TABLET", label: "Tablet" },
          ]
        : dimension === "searchType"
          ? Object.entries(SEARCH_TYPES).map(([value, label]) => ({
              value,
              label,
            }))
          : dimension === "searchAppearance"
            ? appearances
            : null
  const quick = (key: string, value: string) => {
    if (value === "custom" || value === "dimension") {
      if (key === "range") setPreset(value)
      else setCompare(value as Filters["compare"])
      setOpen(true)
      return
    }
    const sp = new URLSearchParams(params.toString())
    sp.set(key, value)
    if (key === "engine" && value !== "google") {
      for (const param of PERFORMANCE_PARAMS) sp.delete(param)
      if (filters.compare === "dimension") sp.set("compare", "previous")
      if (filters.hourly) sp.set("range", "28d")
    }
    if (key === "country") {
      if (value) sp.set("engine", "google")
      else sp.delete("country")
    }
    navigate(sp)
  }
  // Opening the Period menu loads each choice ahead, so picking one shows it
  // at once. Only where the figures are Athena's own: a Google view would ask
  // Google for every one of them.
  const loadPeriodsAhead = () => {
    if (filters.engine === "google" || extraCount || value("country")) return
    for (const range of Object.keys(RANGE_PRESETS)) {
      if (range === filters.preset) continue
      const sp = new URLSearchParams(params.toString())
      sp.set("range", range)
      router.prefetch(`${pathname}?${sp}`)
    }
  }
  const options = (values: Record<string, string>) =>
    Object.entries(values).map(([value, label]) => ({ value, label }))
  const extraCount =
    filters.filters.filter((filter) => filter.dimension !== "country").length +
    Number(filters.searchType !== "web") +
    Number(filters.fresh)
  return (
    <div
      className="mb-4"
      aria-label="Performance filter toolbar"
      aria-busy={pending}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <PerformanceMenu
            className="hidden sm:inline-flex"
            label="Source"
            value={filters.engine}
            options={options({ all: "All", google: "Google", bing: "Bing" })}
            onChange={(value) => quick("engine", value)}
          />
          <PerformanceMenu
            label="Period"
            value={filters.preset}
            options={[
              ...(filters.engine === "google"
                ? [{ value: "24h", label: "24 hours" }]
                : []),
              ...Object.entries(RANGE_PRESETS).map(([value, option]) => ({
                value,
                label: option.label.replace("Last ", ""),
              })),
              { value: "custom", label: "Custom dates" },
            ]}
            onChange={(value) => quick("range", value)}
            onOpen={loadPeriodsAhead}
          />
          <PerformanceMenu
            className="hidden sm:inline-flex"
            label="Compare"
            value={filters.compare}
            options={options({
              none: "Off",
              previous: filters.hourly ? "Previous 24h" : "Previous period",
              ...(!filters.hourly
                ? {
                    year: "Last year",
                    custom: "Custom period",
                    ...(filters.engine === "google"
                      ? { dimension: "Two segments" }
                      : {}),
                  }
                : {}),
            })}
            onChange={(value) => quick("compare", value)}
          />
          {filters.engine !== "bing" && (
            <PerformanceMenu
              className="hidden sm:inline-flex"
              label="Country"
              value={value("country")}
              options={[{ value: "", label: "All" }, ...countries]}
              onChange={(value) => quick("country", value)}
            />
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={cx(
              "inline-flex h-[30px] items-center gap-1.5 rounded-md border border-(--ink)/[0.08] bg-surface px-2.5 text-xs text-(--fg-3) hover:bg-(--ink)/[0.04]",
              focusRing
            )}
          >
            <RiEqualizerLine className="size-3.5" aria-hidden />
            Filters{extraCount > 0 ? ` (${extraCount})` : ""}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span
            role={refreshError ? "alert" : "status"}
            className="text-xs text-(--muted-2)"
          >
            {pending ? "Updating…" : (refreshError ?? "")}
          </span>
          <button
            type="button"
            disabled={pending}
            title="Ask Google and Bing again for this view."
            onClick={() =>
              startTransition(async () => {
                setRefreshError(null)
                try {
                  await refreshPerformance(workspaceId)
                  // The browser's copy of search terms goes too, and the page
                  // reloads so its tables ask Google again.
                  await clearBrowserCache()
                  window.location.reload()
                } catch {
                  setRefreshError("Refresh failed. Try again.")
                }
              })
            }
            className={cx(
              "inline-flex h-[30px] items-center gap-1.5 rounded-md px-2 text-xs text-(--muted-2) hover:bg-(--ink)/[0.04] hover:text-(--fg-2) disabled:opacity-50",
              focusRing
            )}
          >
            <RiRefreshLine
              className={cx("size-3.5", pending && "motion-safe:animate-spin")}
              aria-hidden
            />
            Refresh
          </button>
        </div>
      </div>
      {filters.filters.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {filters.filters.map((filter) => (
            <button
              type="button"
              key={filter.dimension}
              onClick={() =>
                remove(
                  filter.dimension === "searchAppearance"
                    ? "appearance"
                    : filter.dimension
                )
              }
              aria-label={`Remove ${FILTER_NAMES[filter.dimension] ?? filter.dimension} filter`}
              className={cx(
                "flex h-6 max-w-64 items-center gap-1.5 rounded border border-(--ink)/[0.08] px-2 text-[11px] text-(--fg-3)",
                focusRing
              )}
            >
              <span className="truncate">
                {FILTER_NAMES[filter.dimension] ?? filter.dimension}:{" "}
                {filter.dimension === "country"
                  ? (countries.find(
                      (c) => c.value === filter.expression.toLowerCase()
                    )?.label ?? filter.expression)
                  : filter.dimension === "device"
                    ? filter.expression.charAt(0) +
                      filter.expression.slice(1).toLowerCase()
                    : filter.expression}
              </span>
              <RiCloseLine className="size-3" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            className={cx(
              "px-2 text-[11px] text-(--muted-2) hover:text-(--fg-2)",
              focusRing
            )}
            onClick={() =>
              navigate(new URLSearchParams({ engine: filters.engine }))
            }
          >
            Clear
          </button>
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value)
          if (!value) {
            setPreset(filters.preset)
            setCompare(filters.compare)
            setEngine(filters.engine)
            setDimension(filters.compareDimension)
          }
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Performance filters</DialogTitle>
            <DialogDescription>
              Apply a selection to the chart and tables.
            </DialogDescription>
          </DialogHeader>
          <form
            aria-label="Performance filters"
            aria-busy={pending}
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              const sp = new URLSearchParams(params.toString())
              for (const key of [
                ...PERFORMANCE_PARAMS,
                "range",
                "from",
                "to",
                "compare",
                "compareFrom",
                "compareTo",
                "engine",
              ])
                sp.delete(key)
              for (const [key, entry] of data)
                if (typeof entry === "string" && entry.trim())
                  sp.set(key, entry.trim())
              if (
                ["discover", "googleNews"].includes(
                  sp.get("searchType") ?? ""
                ) &&
                sp.get("dimension") === "query"
              )
                sp.set("dimension", "page")
              if (!sp.has("query")) sp.delete("queryOp")
              if (!sp.has("page")) sp.delete("pageOp")
              sp.delete("tablePage")
              setOpen(false)
              navigate(sp)
            }}
            className="mt-4 space-y-4"
          >
            <fieldset
              disabled={pending}
              className="grid min-w-0 grid-cols-2 gap-3"
            >
              <label className={labelClass}>
                Search engine
                <SelectNative
                  aria-label="Search engine"
                  name="engine"
                  value={engine}
                  onChange={(e) => {
                    setEngine(e.target.value as Filters["engine"])
                    if (
                      e.target.value !== "google" &&
                      (preset === "24h" || compare === "dimension")
                    ) {
                      setPreset("28d")
                      setCompare("previous")
                    }
                  }}
                >
                  <option value="google">Google</option>
                  <option value="all">Google and Bing</option>
                  <option value="bing">Bing</option>
                </SelectNative>
              </label>
              <label className={labelClass}>
                Period
                <SelectNative
                  aria-label="Period"
                  name="range"
                  value={preset}
                  onChange={(e) => {
                    setPreset(e.target.value)
                    if (e.target.value === "24h") setCompare("none")
                  }}
                >
                  {google && <option value="24h">Last 24 hours</option>}
                  {Object.entries(RANGE_PRESETS).map(([key, p]) => (
                    <option key={key} value={key}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Custom dates</option>
                </SelectNative>
              </label>
              <label className={labelClass}>
                Compare
                <SelectNative
                  aria-label="Compare"
                  name="compare"
                  value={compare}
                  onChange={(e) =>
                    setCompare(e.target.value as Filters["compare"])
                  }
                >
                  <option value="none">No comparison</option>
                  <option value="previous">
                    Previous {preset === "24h" ? "24 hours" : "period"}
                  </option>
                  {preset !== "24h" && (
                    <>
                      <option value="year">Same period last year</option>
                      <option value="custom">Custom period</option>
                      {google && (
                        <option value="dimension">Two segments</option>
                      )}
                    </>
                  )}
                </SelectNative>
              </label>
              <label className={labelClass}>
                Country
                <SelectNative
                  aria-label="Country"
                  name="country"
                  defaultValue={value("country")}
                  disabled={
                    !google ||
                    (compare === "dimension" && dimension === "country")
                  }
                >
                  <option value="">All countries</option>
                  {countries.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </SelectNative>
              </label>
              <label className={labelClass}>
                Device
                <SelectNative
                  aria-label="Device"
                  name="device"
                  defaultValue={value("device").toUpperCase()}
                  disabled={
                    !google ||
                    (compare === "dimension" && dimension === "device")
                  }
                >
                  <option value="">All devices</option>
                  <option value="DESKTOP">Desktop</option>
                  <option value="MOBILE">Mobile</option>
                  <option value="TABLET">Tablet</option>
                </SelectNative>
              </label>
              <label className={labelClass}>
                Search type
                <SelectNative
                  aria-label="Search type"
                  name="searchType"
                  defaultValue={filters.searchType}
                  disabled={
                    !google ||
                    (compare === "dimension" && dimension === "searchType")
                  }
                >
                  {Object.entries(SEARCH_TYPES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </SelectNative>
              </label>
            </fieldset>
            {!google && (
              <p className="-mt-2 text-xs text-(--muted-2)">
                Country, device and search type work with Google only. Choose
                Google as the search engine to use them.
              </p>
            )}
            {(preset === "custom" || compare === "custom") && (
              <fieldset
                disabled={pending}
                className="grid grid-cols-2 gap-3 md:grid-cols-4"
              >
                {preset === "custom" && (
                  <>
                    <label className={labelClass}>
                      Start date
                      <Input
                        name="from"
                        type="date"
                        defaultValue={filters.range.from}
                        required
                      />
                    </label>
                    <label className={labelClass}>
                      End date
                      <Input
                        name="to"
                        type="date"
                        defaultValue={filters.range.to}
                        required
                      />
                    </label>
                  </>
                )}
                {compare === "custom" && (
                  <>
                    <label className={labelClass}>
                      Comparison start
                      <Input
                        name="compareFrom"
                        type="date"
                        defaultValue={filters.compareRange.from}
                        required
                      />
                    </label>
                    <label className={labelClass}>
                      Comparison end
                      <Input
                        name="compareTo"
                        type="date"
                        defaultValue={filters.compareRange.to}
                        required
                      />
                    </label>
                  </>
                )}
              </fieldset>
            )}
            {compare === "dimension" && google && (
              <fieldset
                disabled={pending}
                className="grid grid-cols-2 gap-3 md:grid-cols-4"
              >
                <label className={labelClass}>
                  Compare dimension
                  <SelectNative
                    aria-label="Compare dimension"
                    name="compareDimension"
                    value={dimension}
                    onChange={(e) =>
                      setDimension(
                        e.target.value as Filters["compareDimension"]
                      )
                    }
                  >
                    {Object.entries(DIMENSIONS)
                      .filter(([key]) => key !== "date")
                      .map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    <option value="searchType">Search type</option>
                  </SelectNative>
                </label>
                {["query", "page"].includes(dimension) && (
                  <label className={labelClass}>
                    Comparison match
                    <SelectNative
                      aria-label="Comparison match"
                      name="compareOperator"
                      defaultValue={filters.compareOperator}
                    >
                      {Object.entries(MATCH_OPERATORS).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </SelectNative>
                  </label>
                )}
                {["A", "B"].map((side) => (
                  <label key={`${dimension}-${side}`} className={labelClass}>
                    Segment {side}
                    {choices ? (
                      <SelectNative
                        aria-label={`Segment ${side}`}
                        name={`compare${side}`}
                        defaultValue={
                          side === "A" ? filters.compareA : filters.compareB
                        }
                        required
                      >
                        <option value="">Choose a value</option>
                        {choices.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </SelectNative>
                    ) : (
                      <Input
                        aria-label={`Segment ${side}`}
                        name={`compare${side}`}
                        defaultValue={
                          side === "A" ? filters.compareA : filters.compareB
                        }
                        maxLength={4096}
                        required
                      />
                    )}
                  </label>
                ))}
              </fieldset>
            )}
            <details
              open={
                filters.filters.some((f) =>
                  ["query", "page", "searchAppearance"].includes(f.dimension)
                ) || undefined
              }
              className="text-xs text-(--fg-3)"
            >
              <summary className="w-fit cursor-pointer rounded py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)">
                Query, page and appearance filters
              </summary>
              <fieldset
                disabled={pending || !google}
                className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2"
              >
                {["query", "page"].map((key) => (
                  <div key={key} className="space-y-2">
                    <label className={labelClass}>
                      {key === "query" ? "Query match" : "Page URL match"}
                      <SelectNative
                        aria-label={
                          key === "query" ? "Query match" : "Page URL match"
                        }
                        name={`${key}Op`}
                        defaultValue={value(`${key}Op`) || "contains"}
                      >
                        {Object.entries(MATCH_OPERATORS).map(([op, label]) => (
                          <option key={op} value={op}>
                            {label}
                          </option>
                        ))}
                      </SelectNative>
                    </label>
                    <label className={labelClass}>
                      {key === "query"
                        ? "Query text or regex"
                        : "Page URL or regex"}
                      <Input
                        name={key}
                        defaultValue={value(key)}
                        maxLength={4096}
                        placeholder={
                          key === "query" ? "e.g. brand|product" : "e.g. /blog/"
                        }
                      />
                    </label>
                  </div>
                ))}
                <div className="space-y-3">
                  <button
                    type="button"
                    className="text-xs text-(--fg-3) underline"
                    disabled={loadingAppearances}
                    onClick={async (event) => {
                      const form = event.currentTarget.form
                      const draft = form
                        ? Object.fromEntries(
                            [...new FormData(form)].filter(
                              (entry): entry is [string, string] =>
                                typeof entry[1] === "string"
                            )
                          )
                        : Object.fromEntries(params.entries())
                      setLoadingAppearances(true)
                      try {
                        setAppearances(
                          await performanceAppearances(workspaceId, draft)
                        )
                      } finally {
                        setLoadingAppearances(false)
                      }
                    }}
                  >
                    {loadingAppearances
                      ? "Loading appearances…"
                      : "Load available appearances"}
                  </button>
                  <label className={labelClass}>
                    Search appearance
                    <SelectNative
                      aria-label="Search appearance"
                      name="appearance"
                      defaultValue={value("appearance")}
                    >
                      <option value="">All appearances</option>
                      {appearances.map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                      {value("appearance") &&
                        !appearances.some(
                          (a) => a.value === value("appearance")
                        ) && (
                          <option value={value("appearance")}>
                            {value("appearance")}
                          </option>
                        )}
                    </SelectNative>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="fresh"
                      value="1"
                      defaultChecked={filters.fresh}
                      className="size-4 accent-blue-500"
                    />
                    Include preliminary data
                  </label>
                </div>
              </fieldset>
              <p className="mt-2 text-(--muted-2)">
                Filters combine with AND. Regex uses Google&apos;s RE2 syntax.
                Use a query regex to include or exclude brand terms.
              </p>
            </details>
            <label className={cx(labelClass, "sm:w-[calc(50%-0.375rem)]")}>
              Extra breakdown table
              <SelectNative
                aria-label="Extra breakdown table"
                name="dimension"
                defaultValue={filters.dimension}
              >
                {Object.entries(DIMENSIONS)
                  .filter(([key]) =>
                    preset === "24h"
                      ? key === "date"
                      : google || ["query", "page", "date"].includes(key)
                  )
                  .map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
              </SelectNative>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" isLoading={pending}>
                Apply filters
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => navigate(new URLSearchParams({ engine }))}
              >
                Reset filters
              </Button>
              <span role="status" className="text-xs text-(--muted-2)">
                {pending
                  ? "Loading performance…"
                  : preset === "24h"
                    ? "Hourly data, Pacific time. Recent data may change."
                    : `${formatRange(filters.range)}${filters.compare !== "none" ? `, vs. ${filters.compare === "dimension" ? filters.comparisonLabel : filters.comparisonLabel.charAt(0).toLowerCase() + filters.comparisonLabel.slice(1)}` : ""}`}
              </span>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
