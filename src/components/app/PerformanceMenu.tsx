
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
} from "@/components/DropdownMenu"
import { RiArrowDownSLine } from "@remixicon/react"
import { cx, focusRing } from "@/lib/utils"

export function PerformanceMenu({
  label,
  value,
  options,
  onChange,
  onOpen,
  disabled = false,
  className,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  /** Runs as the menu opens, to load its choices ahead. */
  onOpen?: () => void
  disabled?: boolean
  className?: string
}) {
  const current =
    options.find((option) => option.value === value)?.label ?? value
  return (
    <DropdownMenu onOpenChange={(open) => { if (open) onOpen?.() }}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`${label}: ${current}`}
          className={cx(
            "group inline-flex h-[30px] shrink-0 items-center overflow-hidden rounded-md border border-(--ink)/[0.08] bg-surface text-xs text-(--fg-2) hover:bg-(--ink)/[0.04] disabled:opacity-50",
            focusRing,
            className
          )}
        >
          <span className="px-2 text-(--muted-2)">{label}</span>
          <span aria-hidden className="h-full w-px bg-(--ink)/[0.08]" />
          <span className="flex max-w-40 items-center gap-1 px-2">
            <span className="truncate">{current}</span>
            <RiArrowDownSLine
              className="size-3.5 shrink-0 text-(--muted-2)"
              aria-hidden
            />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-80 w-60 overflow-y-auto rounded-lg border-(--line-strong) bg-(--surface) p-1 shadow-lg"
      >
        <DropdownMenuLabel className="text-xs">{label}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option.value}
              value={option.value}
              className="py-2 text-xs"
            >
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
