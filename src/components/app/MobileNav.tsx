
import * as React from "react"
import { RiMenuLine, RiCloseLine } from "@remixicon/react"
import { Sidebar } from "./Sidebar"
import { cx, focusRing } from "@/lib/utils"
import type { Workspace } from "@/db/schema"
import type { NavGroup } from "@/app/siteConfig"

export function MobileNav({
  workspaces,
  active,
  groups,
}: {
  workspaces: Workspace[]
  active: Workspace
  groups: NavGroup[]
}) {
  const [open, setOpen] = React.useState(false)

  return (
    <>
      <button
        type="button"
        aria-label="Open navigation"
        onClick={() => setOpen(true)}
        className={cx(
          "rounded-lg border border-(--line) bg-surface p-1.5 text-(--fg-3) shadow-[0_0_0_1px_rgba(0,0,0,0.4),inset_0_1px_0_color-mix(in_srgb,var(--ink)_6%,transparent)] hover:bg-surface-hover lg:hidden",
          focusRing,
        )}
      >
        <RiMenuLine className="size-5" aria-hidden />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/70 backdrop-blur-[6px]"
            onClick={() => setOpen(false)}
          />
          {/* Close on any nav click, so the sheet doesn't cover the page it
              just opened. Cheaper and more reliable than watching the route. */}
          <div
            className="absolute inset-y-0 left-0 flex w-[254px] flex-col border-r border-(--ink)/[0.05] bg-(--bg) shadow-[0_16px_40px_rgba(0,0,0,0.5)]"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) setOpen(false)
            }}
          >
            <div className="flex shrink-0 justify-end p-2">
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setOpen(false)}
                className="rounded-md p-1.5 text-(--muted-2) hover:bg-(--raised) dark:hover:bg-(--raised)"
              >
                <RiCloseLine className="size-5" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <Sidebar workspaces={workspaces} active={active} groups={groups} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
