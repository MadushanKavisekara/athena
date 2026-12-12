
import * as React from "react"
import Link from "@/lib/router/link"
import {
  RiAddLine,
  RiArrowRightSLine,
  RiPencilLine,
  RiUploadCloud2Line,
} from "@remixicon/react"
import { cx, focusRing } from "@/lib/utils"

export type DataTask = "upload" | "enter"

const LOG_LINKS = [
  { label: "Blog", href: "/content" },
  { label: "Backlinks", href: "/backlinks" },
  { label: "Keyword", href: "/keywords/rankings" },
  { label: "AI citation", href: "/ai-search" },
  { label: "Note", href: "/annotations" },
]

/**
 * Three ways to add data by hand. The forms are rendered on the server and
 * passed in, so opening one is instant instead of a page reload.
 */
export function DataTasks({
  initial,
  upload,
  enter,
}: {
  initial: DataTask | null
  upload: React.ReactNode
  enter: React.ReactNode
}) {
  const [open, setOpen] = React.useState<DataTask | null>(initial)
  const toggle = (task: DataTask) => setOpen((current) => (current === task ? null : task))

  return (
    <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Tile
          active={open === "upload"}
          onClick={() => toggle("upload")}
          icon={RiUploadCloud2Line}
          title="Upload a file"
          detail="Search Console ZIP, Ahrefs or Semrush CSV"
        />
        <Tile
          active={open === "enter"}
          onClick={() => toggle("enter")}
          icon={RiPencilLine}
          title="Enter a number"
          detail="One metric for one day"
        />
        <div className="card p-4">
          <RiAddLine className="size-4 text-(--fg-3)" aria-hidden />
          <p className="mt-2 text-sm font-medium leading-5 text-(--fg)">Log something</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {LOG_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={cx(
                  "rounded-full bg-(--line) px-2.5 py-1 text-xs leading-4 text-(--fg-2) hover:bg-(--raised) hover:text-(--fg)",
                  focusRing,
                )}
              >
                {l.label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {open === "upload" && upload}
      {open === "enter" && enter}
    </>
  )
}

function Tile({
  active,
  onClick,
  icon: Icon,
  title,
  detail,
}: {
  active: boolean
  onClick: () => void
  icon: typeof RiAddLine
  title: string
  detail: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className={cx(
        "card card-interactive flex flex-col justify-start p-4 text-left",
        active && "bg-surface-hover shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_16%,transparent)]!",
        focusRing,
      )}
    >
      <span className="flex items-center justify-between">
        <Icon className="size-4 text-(--fg-3)" aria-hidden />
        <RiArrowRightSLine
          className={cx(
            "size-4 text-(--dim) transition-transform",
            active && "rotate-90 text-(--fg-3)",
          )}
          aria-hidden
        />
      </span>
      <span className="mt-2 block text-sm font-medium leading-5 text-(--fg)">{title}</span>
      <span className="block text-xs leading-4 text-(--muted-2)">{detail}</span>
    </button>
  )
}
