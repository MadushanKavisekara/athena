import {
  RiArrowDownSLine,
  RiBarChartBoxLine,
  RiCompass3Line,
  RiFileChartLine,
  RiGoogleLine,
  RiLineChartLine,
  RiSearchLine,
} from "@remixicon/react"
import { DataSourceForm } from "./DataSourceForm"
import { GoogleSourceControls } from "./GoogleSourceControls"
import { BingSourceControls, type BingAccount } from "./BingSourceControls"
import { relativeTime } from "@/lib/format"
import type { DataSourceDef, SourceStatus } from "@/lib/dataSources"
import { cx } from "@/lib/utils"
import type { Connection, Workspace } from "@/db/schema"
import type { ConnectionSummary } from "@/lib/dataforseo/types"
import { DataForSeoControls } from "./DataForSeoControls"
import { PostHogControls } from "./PostHogControls"
import type { PostHogSummary } from "@/lib/posthog/credentials"

const ICONS: Record<string, typeof RiGoogleLine> = {
  gsc: RiGoogleLine,
  ga4: RiLineChartLine,
  bing: RiSearchLine,
  rank: RiFileChartLine,
  dataforseo: RiCompass3Line,
  posthog: RiBarChartBoxLine,
}

const STATUS: Record<SourceStatus, { label: string; dot: string }> = {
  connected: { label: "Connected", dot: "bg-(--good)" },
  configured: { label: "Set up", dot: "bg-(--good)" },
  error: { label: "Needs attention", dot: "bg-(--bad)" },
  skipped: { label: "Not connected", dot: "bg-(--line-strong)" },
  disconnected: { label: "Not connected", dot: "bg-(--line-strong)" },
}

/** "sc-domain:example.com" and "https://example.com/" both read as the site. */
function readableProperty(value: string | null) {
  if (!value) return value
  if (value.startsWith("sc-domain:")) return value.slice("sc-domain:".length)
  return value.replace(/^https?:\/\//, "").replace(/\/$/, "")
}

/**
 * One line per source: what it is, what it's pointed at, whether it works,
 * and one button. Everything needed to change it opens in place, so the list
 * stays short until you need the detail.
 */
export function ConnectionRow({
  source,
  status,
  workspace,
  connection,
  open,
  emphasis,
  seoConnection,
  bing,
  postHog,
  canManage = false,
}: {
  source: DataSourceDef
  status: SourceStatus
  workspace: Workspace
  connection?: Pick<Connection, "provider" | "status" | "lastSyncedAt" | "lastError">
  open?: boolean
  /** The one source to nudge: only the first unconnected row gets the accent. */
  emphasis?: boolean
  seoConnection?: ConnectionSummary
  /** The person's Bing account, loaded by the page. Only the Bing row uses it. */
  bing?: BingAccount
  /** Whether PostHog is connected, never its key. Only the PostHog row uses it. */
  postHog?: PostHogSummary
  canManage?: boolean
}) {
  const Icon = ICONS[source.id] ?? RiFileChartLine
  // For a Google source, "configured" means a property is chosen but Google
  // hasn't granted access: a step still to do, not a finished state.
  const needsGrant = status === "configured" && source.mode === "oauth"
  const ui = needsGrant
    ? { label: "Needs Google permission", dot: "bg-(--warn)" }
    : (STATUS[status] ?? STATUS.disconnected)
  const isSetUp = !needsGrant && (status === "connected" || status === "configured")
  // Show a select's label ("Semrush"), not its stored value ("semrush").
  const values = source.fields
    .map((f) => {
      const v = (workspace as unknown as Record<string, string | null>)[f.key]
      return f.options?.find((o) => o.value === v)?.label ?? readableProperty(v)
    })
    .filter((v): v is string => Boolean(v))
  const summary = isSetUp
    ? [
        source.id === "dataforseo"
          ? "Your private connection · On-demand collection"
          : source.id === "posthog" && postHog?.connected
            ? `Project ${postHog.projectId}`
            : values.join(" · "),
        connection?.lastSyncedAt && `updated ${relativeTime(connection.lastSyncedAt)}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : source.tagline.replace(/\.$/, "")

  return (
    <details
      open={open}
      className="group border-b border-(--line) last:border-b-0 [&_summary::-webkit-details-marker]:hidden"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-(--ink)/[0.02]">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface ring-1 ring-(--ink)/[0.06]">
          <Icon className="size-4 text-(--fg-3)" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium leading-5 text-(--fg)">
            {source.name}
          </span>
          <span className="block truncate text-xs leading-4 text-(--muted-2)">{summary}</span>
        </span>
        <span className="hidden shrink-0 items-center gap-1.5 text-xs text-(--fg-3) sm:inline-flex">
          <span className={cx("size-1.5 rounded-full", ui.dot)} aria-hidden />
          {ui.label}
        </span>
        <span
          className={cx(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-medium",
            emphasis
              ? "bg-blue-500 text-(--on-accent)"
              : "border border-(--line-strong) bg-surface text-(--fg)",
          )}
        >
          {isSetUp ? "Manage" : "Connect"}
          <RiArrowDownSLine className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>

      <div className="border-t border-(--line) bg-(--sunken) px-4 py-4 sm:pl-[60px]">
        {connection?.lastError && status === "error" && (
          <p className="mb-4 text-xs text-(--bad-text)">{connection.lastError}</p>
        )}
        {!canManage && source.id !== "dataforseo" ? (
          <p className="text-xs text-(--muted-2)">Only the installation owner can change this connection.</p>
        ) : source.id === "dataforseo" && seoConnection ? (
          <DataForSeoControls workspaceId={workspace.id} summary={seoConnection} />
        ) : source.id === "posthog" && postHog ? (
          <PostHogControls workspaceId={workspace.id} summary={postHog} />
        ) : <DataSourceForm source={source} workspace={workspace} />}
        {canManage && source.mode === "oauth" && (source.id === "gsc" || source.id === "ga4") && (
          <GoogleSourceControls workspaceId={workspace.id} provider={source.id} status={status} />
        )}
        {canManage && source.id === "bing" && bing && <BingSourceControls workspace={workspace} bing={bing} />}
        {!isSetUp && (
          <p className="mt-4 text-xs text-(--muted-2)">Without it: {source.skipConsequence}</p>
        )}
      </div>
    </details>
  )
}
