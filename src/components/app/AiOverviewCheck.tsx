import * as React from "react"
import { RiSparklingLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { checkAiOverviews } from "@/actions/aiSearch"
import { hostOf, money } from "@/lib/dataforseo/types"
import { cx } from "@/lib/utils"
import { StatusMessage, type Status } from "./StatusMessage"

const CHUNK = 5

/**
 * Checks Google's AI Overview for every target keyword, five at a time. The
 * price on the button is the most it can cost; each keyword is approved at
 * its share of that.
 */
export function AiOverviewCheckButton({ workspaceId, keywordIds, priceEach }: { workspaceId: string; keywordIds: string[]; priceEach: number }) {
  const [status, setStatus] = React.useState<Status>(null)
  const [approved, setApproved] = React.useState(priceEach)
  const [progress, setProgress] = React.useState<number | null>(null)
  const ids = keywordIds.slice(0, 100)

  async function run() {
    setStatus(null)
    setProgress(0)
    let done = 0
    for (let i = 0; i < ids.length; i += CHUNK) {
      const result = await checkAiOverviews(workspaceId, ids.slice(i, i + CHUNK), approved)
      if (!result.ok) {
        if (result.priceMicros) setApproved(result.priceMicros)
        setStatus({ ok: false, error: done ? `Checked ${done}, then stopped: ${result.error}` : result.error })
        setProgress(null)
        return
      }
      done += result.checked ?? 0
      setProgress(done)
    }
    setProgress(null)
    setStatus({ ok: true, message: `Checked ${done} keyword${done === 1 ? "" : "s"} in Google.` })
  }

  if (ids.length === 0) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <StatusMessage state={status} className="text-xs" />
      <Button variant="secondary" isLoading={progress !== null} onClick={run}
        title="Looks up each target keyword on Google and records whether its AI Overview cites your site. The price is the most it can cost.">
        <RiSparklingLine className="mr-1 size-4" aria-hidden />
        {progress !== null ? `Checked ${progress} of ${ids.length}` : `Check AI Overviews · up to ${money(approved * ids.length)}`}
      </Button>
    </span>
  )
}

const day = (value: Date | string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })

/** What Google's AI Overview did for one keyword at its last check. */
export function AiOverviewCell({ state, url, sources, checkedAt }: {
  state: string | null; url: string | null; sources: string[] | null; checkedAt: Date | string | null
}) {
  if (!state || !checkedAt) return <span className="text-xs text-(--dim)">-</span>
  const when = `checked ${day(checkedAt)}`
  if (state === "cited") {
    return <a href={url ?? undefined} target="_blank" rel="noreferrer" title={`Google's AI Overview cites your page, ${when}`}
      className="inline-flex rounded-full bg-(--good)/10 px-2 py-0.5 text-xs text-(--good-text) hover:underline">Cited</a>
  }
  if (state === "not_cited") {
    const others = (sources ?? []).map((s) => hostOf(s) ?? s).slice(0, 5).join(", ")
    return <span title={`An AI Overview shows, but cites ${others || "other sites"}. ${when}`}
      className={cx("inline-flex rounded-full bg-(--warn)/10 px-2 py-0.5 text-xs text-(--warn-text)")}>Not cited</span>
  }
  return <span title={`No AI Overview for this search, ${when}`} className="text-xs text-(--muted-2)">No overview</span>
}
