import { RiInformationLine } from "@remixicon/react"
import { cx } from "@/lib/utils"

/**
 * A caveat the reader should keep in mind while reading the page. Quiet enough
 * to sit above the numbers without shouting over them.
 */
export function Notice({
  title,
  children,
  className,
}: {
  title: string
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cx("card flex gap-3 px-4 py-3.5", className)}>
      <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-md bg-(--warn)/15">
        <RiInformationLine className="size-3.5 text-(--warn-text)" aria-hidden />
      </span>
      <div className="min-w-0 text-sm leading-5">
        <p className="font-medium text-(--fg)">{title}</p>
        {children && <div className="mt-0.5 text-(--fg-3)">{children}</div>}
      </div>
    </div>
  )
}
