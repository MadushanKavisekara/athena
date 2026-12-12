import { cx } from "@/lib/utils"

export function KpiRow({
  caption,
  children,
  columns = 4,
}: {
  caption?: string
  children: React.ReactNode
  columns?: 3 | 4 | 5
}) {
  return (
    <section>
      {caption && (
        <p className="mb-2.5 text-[13px] text-(--dim)">
          {caption}
        </p>
      )}
      <div
        className={cx(
          "grid grid-cols-1 gap-3.5 sm:grid-cols-2",
          columns === 5 ? "lg:grid-cols-3 xl:grid-cols-5" : columns === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3",
        )}
      >
        {children}
      </div>
    </section>
  )
}
