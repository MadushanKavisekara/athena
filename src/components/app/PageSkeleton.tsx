import { cx } from "@/lib/utils"

/**
 * The grey outline a page shows while its data loads. The title is real so
 * the click registers at once; everything below is a placeholder in the shape
 * of what's coming, so nothing jumps when it arrives.
 */
type Section =
  /** A row of four small stat cards. */
  | "cards"
  /** Two-by-two KPI cards, as on Overview and Organic Search. */
  | "kpis"
  /** A large chart panel. */
  | "chart"
  /** A chart beside a narrow column of cards. */
  | "chart-side"
  /** A table panel with a handful of rows. */
  | "table"
  /** The writing board's columns. */
  | "board"
  /** Tabs under the title. */
  | "tabs"
  /** A short form with three fields and a submit button. */
  | "form"
  /** A research search bar: a wide box, small menus and a button. */
  | "search"

function Block({ className }: { className?: string }) {
  return <div className={cx("rounded bg-(--ink)/[0.06] motion-safe:animate-pulse", className)} />
}

function Shell({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cx("card", className)}>{children}</div>
  )
}

function Card() {
  return (
    <Shell className="p-5">
      <Block className="h-3.5 w-24" />
      <Block className="mt-3 h-6 w-16" />
    </Shell>
  )
}

function Chart({ className }: { className?: string }) {
  return (
    <Shell className={className}>
      <div className="px-5 pt-4 pb-3">
        <Block className="h-3.5 w-32" />
        <Block className="mt-2 h-3 w-64 max-w-full" />
      </div>
      <div className="px-5 pb-5">
        <Block className="h-[260px] w-full" />
      </div>
    </Shell>
  )
}

function Table() {
  return (
    <Shell>
      <div className="flex items-center justify-between px-5 pt-4 pb-3">
        <Block className="h-3.5 w-32" />
        <Block className="h-8 w-40" />
      </div>
      <div className="divide-y divide-(--ink)/[0.05] px-1 pb-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3.5">
            <Block className="h-3.5 flex-1" />
            <Block className="h-3.5 w-16" />
            <Block className="hidden h-3.5 w-16 sm:block" />
            <Block className="hidden h-3.5 w-16 sm:block" />
          </div>
        ))}
      </div>
    </Shell>
  )
}

function Board() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="lane p-1.5">
          <Block className="m-2 h-3.5 w-20" />
          <Shell className="mt-1 h-20" />
          {i === 0 && <Shell className="mt-1.5 h-20" />}
        </div>
      ))}
    </div>
  )
}

function render(section: Section, key: number) {
  switch (section) {
    case "form":
      return <div key={key} className="space-y-5">
        {Array.from({ length: 3 }, (_, i) => <div key={i}><Block className="h-4 w-32" /><Block className="mt-2 h-10 w-full" /></div>)}
        <Block className="h-10 w-full" />
      </div>
    case "search":
      return <div key={key} className="flex flex-wrap gap-2">
        <Block className="h-[34px] min-w-0 flex-[1_1_320px]" />
        <Block className="h-[34px] w-28" /><Block className="h-[34px] w-28" /><Block className="h-[34px] w-28" />
      </div>
    case "cards":
      return (
        <div key={key} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <Card key={i} />)}
        </div>
      )
    case "kpis":
      return (
        <div key={key} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => <Card key={i} />)}
        </div>
      )
    case "chart":
      return <Chart key={key} />
    case "chart-side":
      return (
        <div key={key} className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Chart className="lg:col-span-2" />
          <div className="flex flex-col gap-3">
            <Card />
            <Card />
          </div>
        </div>
      )
    case "table":
      return <Table key={key} />
    case "board":
      return <Board key={key} />
    case "tabs":
      return (
        <div key={key} className="flex gap-4">
          <Block className="h-4 w-16" />
          <Block className="h-4 w-16" />
        </div>
      )
  }
}

export function PageSkeleton({
  title,
  filters,
  sections,
  bare,
}: {
  title?: string
  /** No title row, for pages inside a frame that already shows one (Settings). */
  bare?: boolean
  /** Leave room for the date range picker, so the title doesn't shift. */
  filters?: boolean
  sections: Section[]
}) {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      {!bare && (
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          {title ? (
            <h1 className="whitespace-nowrap text-xl font-semibold leading-6 tracking-[-0.01em] text-(--fg)">
              {title}
            </h1>
          ) : (
            <Block className="h-6 w-32" />
          )}
          {filters && <Block className="h-9 w-full max-w-md" />}
        </div>
      )}
      <div className="flex flex-col gap-3">{sections.map(render)}</div>
    </div>
  )
}
