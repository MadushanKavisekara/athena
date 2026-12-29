import { EditOnly, OwnerOnly, useAccess, useCanEdit } from "@/components/app/Access"
import Link from "@/lib/router/link"
import { PageHeader } from "@/components/app/PageHeader"
import { EmptyState } from "@/components/app/Panel"
import { Notice } from "@/components/app/Notice"
import { ResearchChargeForm } from "@/components/app/ResearchChargeForm"
import { SearchBar, RefreshButton } from "@/components/app/research/SearchBar"
import { KeywordReport } from "@/components/app/research/KeywordReport"
import { CompetitorReport } from "@/components/app/research/CompetitorReport"
import { BacklinkReport } from "@/components/app/research/BacklinkReport"
import { SerpReport } from "@/components/app/research/SerpReport"
import { AiVisibilityReport } from "@/components/app/research/AiVisibilityReport"
import { SavedResearch } from "@/components/app/research/SavedResearch"
import { money, type ConnectionSummary, type ExplorerKind } from "@/lib/dataforseo/types"
import { RESEARCH_PAGES, researchPath } from "@/lib/researchNavigation"
import type { ResearchExplorerData } from "@/components/app/research/explorerData"
import { cx, focusRing } from "@/lib/utils"

const EMPTY: Record<ExplorerKind, { title: string; description: string }> = {
  keywords: { title: "See the keywords a site ranks for", description: "Search a domain or page to see its keywords, positions, traffic and difficulty." },
  competitors: { title: "Find the sites you compete with", description: "Search a domain to see which sites rank for the same keywords." },
  backlinks: { title: "See who links to a site", description: "Search a domain or page to see its linking sites, anchors and new links." },
  serp: { title: "See what Google shows for a keyword", description: "Search a keyword to see every block on the results page and where you appear." },
  ai_visibility: { title: "See how AI answers talk about a site", description: "Search a domain to see how often ChatGPT and Google's AI Overviews mention it, the questions people asked, and which sites the answers cited." },
}

function AccountBadge({ summary }: { summary: ConnectionSummary }) {
  const mine = useAccess().role === "owner"
  const canSearch = useCanEdit("/research")
  // The account is the owner's: people who edit see what is left to spend.
  if (!canSearch || (!mine && !summary.connected)) return null
  if (!summary.connected) return <Link href="/settings/integrations?source=dataforseo" className={cx("text-xs text-(--accent) hover:underline", focusRing)}>Connect DataForSEO</Link>
  const used = summary.dailyLimitMicros > 0 ? Math.min(100, summary.usedMicros / summary.dailyLimitMicros * 100) : 100
  const look = "inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-xs tabular-nums text-(--muted-2)"
  const spending = <>
    <span className="size-1.5 rounded-full bg-(--good)" aria-hidden />
    {summary.balance !== null && <span>{money(summary.balance * 1_000_000)} balance</span>}
    <span role="meter" aria-label="Research spending today" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)}
      className="inline-block h-1 w-12 overflow-hidden rounded-full bg-(--ink)/[0.08]"><span className="block h-full rounded-full bg-(--warn)" style={{ width: `${used}%` }} /></span>
    <span>{money(summary.usedMicros)} of {money(summary.dailyLimitMicros)} today</span>
  </>
  if (!mine) return <span title="The owner's DataForSEO balance and today's research spending." className={look}>{spending}</span>
  return <Link href="/settings/integrations?source=dataforseo" title="DataForSEO balance and today's research spending. Manage in Settings, Integrations."
    className={cx(look, "hover:text-(--fg-2)", focusRing)}>{spending}</Link>
}

/** One SEO Explorer page, drawn from what loadResearchExplorer returned. */
export function ResearchExplorerPage({ data }: { data: ResearchExplorerData | null }) {
  if (!data) return null
  const { summary } = data
  const tool = RESEARCH_PAGES.find((item) => item.id === data.page)!
  const header = <PageHeader title={tool.name} actions={<AccountBadge summary={summary} />} />

  if (data.page === "saved") return <>
    {header}
    <SavedResearch runs={data.runs} />
  </>

  const { page: kind, workspaceId, domain, initial, recent, requestedMissing, elsewhere, selected } = data

  let report: React.ReactNode = null
  if (data.report) {
    const { run, meta, collectedAt } = data.report
    const props = {
      workspaceId,
      run,
      meta,
      refresh: <EditOnly key="refresh"><RefreshButton workspaceId={workspaceId} input={run.input} prices={summary.prices} connected={summary.connected} /></EditOnly>,
    }
    report = kind === "keywords" ? <KeywordReport key={run.id} {...props} />
      : kind === "competitors" ? <CompetitorReport key={run.id} {...props} />
      : kind === "backlinks" ? <BacklinkReport key={run.id} {...props} collectedAt={collectedAt} />
      : kind === "ai_visibility" ? <AiVisibilityReport key={run.id} {...props} />
      : <SerpReport key={run.id} {...props} ownDomain={domain} />
  }
  const unresolved = selected && (selected.status === "running" || selected.status === "unknown")

  return <>
    {header}
    <EditOnly><SearchBar key={`${workspaceId}:${JSON.stringify(initial)}`} workspaceId={workspaceId} initial={initial} prices={summary.prices} connected={summary.connected} recent={recent} /></EditOnly>
    {!summary.connected && <OwnerOnly><Notice className="mb-4" title="Connect DataForSEO to search">
      Your saved research stays available. <Link href="/settings/integrations?source=dataforseo" className="text-(--accent) hover:underline">Connect in Settings, Integrations</Link>.
    </Notice></OwnerOnly>}
    {requestedMissing && <p role="status" className="mb-4 text-sm text-(--warn-text)">That research is not in your current workspace.</p>}
    {elsewhere && <p role="status" className="mb-4 text-sm text-(--warn-text)">This collection belongs to another tool. <Link className="underline" href={`${researchPath(elsewhere.kind)}?run=${elsewhere.id}`}>Open it there</Link>.</p>}
    {selected?.error && <p role="status" className="mb-3 text-sm text-(--warn-text)">{selected.error}</p>}
    {unresolved && <section className="card mb-4 px-5 py-4 text-sm">
      <p className="break-words text-(--warn-text)">{selected.status === "running" ? "This search is running or its response was interrupted." : "The final charge for this search is unknown."} Athena will not retry it. Its estimated cost stays held. Reference: {selected.reference}.</p>
      <OwnerOnly><div className="mt-4"><ResearchChargeForm workspaceId={workspaceId} id={selected.id} /></div></OwnerOnly>
    </section>}
    {report ?? (!unresolved && !selected?.error && <section className="card"><EmptyState {...EMPTY[kind as ExplorerKind]} /></section>)}
  </>
}
