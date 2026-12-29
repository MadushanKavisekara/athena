
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import {
  RiCheckLine,
  RiAddLine,
} from "@remixicon/react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu"
import { setActiveWorkspace } from "@/actions/workspace"
import { NewWorkspaceDialog } from "./NewWorkspaceDialog"
import { UpDownIcon } from "./NavIcons"
import { cx, focusRing } from "@/lib/utils"
import type { Workspace } from "@/db/schema"

/** A workspace someone else owns and shared. */
export type SharedChoice = { id: string; slug: string; name: string; sharedBy: string; canEdit: boolean }

export type SwitcherProps = {
  workspaces: Workspace[]
  active: Workspace
  shared?: SharedChoice[]
  /** Who shared the open workspace, when it isn't your own. */
  sharedBy?: string | null
}

export function WorkspaceSwitcher({ workspaces, active, shared = [], sharedBy = null }: SwitcherProps) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  const [creating, setCreating] = React.useState(false)

  function select(slug: string) {
    if (slug === active.slug) return
    startTransition(async () => {
      await setActiveWorkspace(slug)
      router.refresh()
    })
  }

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cx(
            "flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-(--ink)/[0.03]",
            pending && "opacity-60",
            focusRing,
          )}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold leading-[17px] text-(--fg)">
              {active.name}
            </span>
            <span className="block truncate text-xs leading-[14px] text-(--dim)">
              {sharedBy ? `Shared by ${sharedBy}` : active.domain}
              {!sharedBy && active.isSample && " · Sample"}
            </span>
          </span>
          <UpDownIcon
            className="size-4 shrink-0 text-(--dim)"
            aria-hidden
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {workspaces.length > 0 && <DropdownMenuLabel>Workspaces</DropdownMenuLabel>}
        {workspaces.map((w) => (
          <DropdownMenuItem key={w.id} onSelect={() => select(w.slug)}>
            <span className="flex w-full items-center gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{w.name}</span>
                <span className="block truncate text-xs text-(--muted-2)">
                  {w.domain}
                  {w.isSample && " · Sample"}
                </span>
              </span>
              {w.slug === active.slug && (
                <RiCheckLine className="size-4 shrink-0 text-(--muted-2)" aria-hidden />
              )}
            </span>
          </DropdownMenuItem>
        ))}
        {shared.length > 0 && (
          <>
            {workspaces.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>Shared with you</DropdownMenuLabel>
            {shared.map((w) => (
              <DropdownMenuItem key={w.id} onSelect={() => select(w.slug)}>
                <span className="flex w-full items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{w.name}</span>
                    <span className="block truncate text-xs text-(--muted-2)">
                      By {w.sharedBy}, {w.canEdit ? "can edit" : "can view"}
                    </span>
                  </span>
                  {w.slug === active.slug && (
                    <RiCheckLine className="size-4 shrink-0 text-(--muted-2)" aria-hidden />
                  )}
                </span>
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        {/* Tremor's DropdownMenuItem omits asChild, so open on select. */}
        <DropdownMenuItem onSelect={() => setCreating(true)}>
          <span className="flex items-center gap-2">
            <RiAddLine className="size-4 shrink-0 text-(--muted-2)" aria-hidden />
            New workspace
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <NewWorkspaceDialog open={creating} onOpenChange={setCreating} />
    </>
  )
}
