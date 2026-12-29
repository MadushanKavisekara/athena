
import { EditOnly } from "@/components/app/Access"
import * as React from "react"
import Link from "@/lib/router/link"
import { RiArrowDownSLine } from "@remixicon/react"
import { toggleAuditIssue } from "@/actions/audits"
import type { DoneState } from "@/lib/audit/done"
import type { ResolvedIssue } from "@/lib/audit/types"
import { cx, focusRing } from "@/lib/utils"
import { SafeMarkup, SEVERITY_DOT, SeverityTag, Tag } from "./visuals"

export function IssueCard({
  issue,
  state,
  workspaceId,
  defaultOpen,
  sitewideHref,
  sitewidePages,
  alsoTitle,
  affected,
}: {
  issue: ResolvedIssue
  state: DoneState
  workspaceId: string
  defaultOpen?: boolean
  /** Link to the site-wide fixes list */
  sitewideHref?: string
  /** How many pages the same site-wide fix clears */
  sitewidePages?: number
  /** Title of a related site-wide fix */
  alsoTitle?: string
  /** Affected pages, shown on the site-wide list */
  affected?: { path: string; href: string }[]
}) {
  const [open, setOpen] = React.useState(Boolean(defaultOpen))
  const [done, setDone] = React.useOptimistic(state === "done")
  const [pending, startTransition] = React.useTransition()
  const bodyId = React.useId()

  function toggle(next: boolean) {
    startTransition(async () => {
      setDone(next)
      await toggleAuditIssue(workspaceId, issue.key, next)
    })
  }

  return (
    <article
      className={cx(
        "card",
        done && "opacity-70",
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((o) => !o)}
        className={cx("flex w-full items-start gap-3 rounded-lg px-4 py-3 text-left", focusRing)}
      >
        <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY_DOT[issue.sev])} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={cx("block text-sm font-medium text-(--fg)", done && "line-through decoration-(--dim)")}>
            {issue.title}
          </span>
          <span className="mt-2 flex flex-wrap gap-1.5">
            <SeverityTag sev={issue.sev} />
            <Tag>{issue.cat}</Tag>
            {issue.sitewide && sitewidePages != null && <Tag>Site-wide fix</Tag>}
            {affected && <Tag>{affected.length} pages</Tag>}
            {done && <Tag tone="good">Done</Tag>}
            {!done && state === "back" && <Tag tone="warn">Marked done, still found</Tag>}
          </span>
        </span>
        <RiArrowDownSLine
          className={cx("mt-0.5 size-4 shrink-0 text-(--dim) transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>

      {open && (
        <div id={bodyId} className="grid gap-5 border-t border-(--line) px-4 py-4 md:grid-cols-2 md:pl-9">
          <section>
            <h4 className="text-xs font-medium text-(--muted)">What we found</h4>
            {issue.note && (
              <p className="mt-2 text-sm font-medium leading-relaxed text-(--fg)">
                <SafeMarkup html={issue.note} />
              </p>
            )}
            <p className="mt-2 text-sm leading-relaxed text-(--fg-2)">
              <SafeMarkup html={issue.ev} />
            </p>
            {issue.sitewide && sitewidePages != null && sitewideHref && (
              <p className="mt-3 text-xs text-(--muted-2)">
                The same fix clears this on {sitewidePages} pages.{" "}
                <Link href={sitewideHref} className="text-(--fg) underline-offset-2 hover:underline">
                  See all
                </Link>
              </p>
            )}
            {alsoTitle && sitewideHref && (
              <p className="mt-3 text-xs text-(--muted-2)">
                Related site-wide fix:{" "}
                <Link href={sitewideHref} className="text-(--fg) underline-offset-2 hover:underline">
                  {alsoTitle}
                </Link>
              </p>
            )}
            {affected && (
              <div className="mt-3 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                {affected.map((page) => (
                  <Link
                    key={page.href}
                    href={page.href}
                    className="rounded-md border border-(--raised) px-2 py-0.5 text-xs text-(--fg-3) hover:border-(--line-strong) hover:text-(--fg)"
                  >
                    {page.path}
                  </Link>
                ))}
              </div>
            )}
          </section>
          <section>
            <h4 className="text-xs font-medium text-(--muted)">What to do</h4>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-sm leading-relaxed text-(--fg-2) marker:text-(--dim)">
              {issue.steps.map((step, i) => (
                <li key={i}>
                  <SafeMarkup html={step} />
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-(--muted-2)">
              <span className="text-(--fg-3)">Where:</span> {issue.where}
            </p>
            <EditOnly>
            <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md border border-(--raised) px-3 py-2 text-sm text-(--fg) hover:border-(--line-strong)">
              <input
                type="checkbox"
                checked={done}
                disabled={pending}
                onChange={(e) => toggle(e.target.checked)}
                className="size-4 rounded border-(--line-strong) bg-transparent text-(--good-text) focus:ring-(--good)"
              />
              Mark as done
            </label>
            </EditOnly>
          </section>
        </div>
      )}
    </article>
  )
}
