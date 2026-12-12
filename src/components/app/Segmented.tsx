import Link from "@/lib/router/link"
import { cx, focusRing } from "@/lib/utils"
import { selectedSurface } from "./selected"

/** Small pill switch built from links, so the choice lives in the URL. */
export function SegmentedLinks({
  options,
  active,
  label,
  className,
}: {
  options: { id: string; label: string; href: string }[]
  active: string
  label: string
  className?: string
}) {
  return (
    <nav
      aria-label={label}
      className={cx(
        "inline-flex h-[34px] max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-surface p-0.5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_6%,transparent)] [scrollbar-width:none]",
        className,
      )}
    >
      {options.map((option) => {
        const isActive = option.id === active
        return (
          <Link
            key={option.id}
            href={option.href}
            scroll={false}
            aria-current={isActive ? "page" : undefined}
            className={cx(
              "flex h-full shrink-0 items-center whitespace-nowrap rounded-md px-3 text-xs font-medium",
              isActive
                ? selectedSurface
                : "text-(--muted-2) hover:text-(--fg)",
              focusRing,
            )}
          >
            {option.label}
          </Link>
        )
      })}
    </nav>
  )
}
