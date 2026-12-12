
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import {
  RiAlertFill,
  RiCheckboxCircleFill,
  RiErrorWarningFill,
  RiNotification3Line,
} from "@remixicon/react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu"
import { markNotificationsRead } from "@/actions/notifications"
import { setActiveWorkspace } from "@/actions/workspace"
import { relativeTime } from "@/lib/format"
import { cx, focusRing } from "@/lib/utils"

export type BellNotice = {
  id: string
  level: string
  title: string
  body: string | null
  href: string | null
  createdAt: Date
  readAt: Date | null
  workspaceId: string | null
  workspaceName: string | null
  workspaceSlug: string | null
}

const LEVEL = {
  error: { icon: RiErrorWarningFill, color: "text-(--bad-text)", label: "Problem" },
  warning: { icon: RiAlertFill, color: "text-(--warn-text)", label: "Needs a look" },
  success: { icon: RiCheckboxCircleFill, color: "text-(--good-text)", label: "Done" },
} as const

/**
 * The bell in the header. It collects what happened while you were away:
 * a source that didn't update, a weekly audit or index check that finished.
 * Opening it marks everything as read; the unread ones stay highlighted
 * until it closes.
 */
export function NotificationBell({
  notices,
  activeWorkspaceId,
}: {
  notices: BellNotice[]
  activeWorkspaceId: string
}) {
  const router = useRouter()
  const [highlight, setHighlight] = React.useState<Set<string>>(new Set())
  const [cleared, setCleared] = React.useState(false)
  const unread = cleared ? 0 : notices.filter((n) => !n.readAt).length
  const showWorkspace = new Set(notices.map((n) => n.workspaceId)).size > 1

  function onOpenChange(open: boolean) {
    if (open && unread) {
      setHighlight(new Set(notices.filter((n) => !n.readAt).map((n) => n.id)))
      setCleared(true)
      void markNotificationsRead().catch(() => setCleared(false))
    }
    if (!open) setHighlight(new Set())
  }

  async function openNotice(notice: BellNotice) {
    if (!notice.href?.startsWith("/")) return
    if (notice.workspaceSlug && notice.workspaceId !== activeWorkspaceId) {
      await setActiveWorkspace(notice.workspaceSlug).catch(() => {})
    }
    router.push(notice.href)
    router.refresh()
  }

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
          className={cx(
            "relative flex size-8 items-center justify-center rounded-full text-(--fg-3) hover:bg-(--ink)/[0.06] hover:text-(--fg) data-[state=open]:bg-(--ink)/[0.08] data-[state=open]:text-(--fg)",
            focusRing,
          )}
        >
          <RiNotification3Line className="size-[18px]" aria-hidden />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-(--bad) px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="px-3 py-2.5">
          <p className="text-sm font-medium text-(--fg)">Notifications</p>
          <p className="text-xs text-(--muted-2)">Daily updates, weekly audits and index checks</p>
        </div>
        <DropdownMenuSeparator className="my-0" />
        {notices.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-(--muted-2)">
            Nothing yet. When an update fails or a weekly check finishes, it shows up here.
          </p>
        ) : (
          <div className="max-h-[min(28rem,70dvh)] overflow-y-auto p-1">
            {notices.map((notice) => {
              const level = LEVEL[notice.level as keyof typeof LEVEL] ?? LEVEL.success
              const Icon = level.icon
              const fresh = highlight.has(notice.id)
              return (
                <DropdownMenuItem
                  key={notice.id}
                  onSelect={() => void openNotice(notice)}
                  className={cx("items-start gap-2.5 px-2 py-2", fresh && "bg-(--ink)/[0.04]")}
                >
                  <Icon className={cx("mt-0.5 size-4 shrink-0", level.color)} aria-label={level.label} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 text-sm font-medium leading-5 text-(--fg)">
                        {notice.title}
                      </span>
                      {fresh && <span className="size-1.5 shrink-0 self-center rounded-full bg-(--accent)" aria-label="New" />}
                    </span>
                    {notice.body && (
                      <span className="mt-0.5 block text-xs leading-4 text-(--fg-3)">{notice.body}</span>
                    )}
                    <span className="mt-1 block text-[11px] leading-4 text-(--muted-2)">
                      {showWorkspace && notice.workspaceName ? `${notice.workspaceName} · ` : ""}
                      {relativeTime(notice.createdAt)}
                    </span>
                  </span>
                </DropdownMenuItem>
              )
            })}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
