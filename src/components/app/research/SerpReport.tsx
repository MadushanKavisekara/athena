
import { EditOnly } from "@/components/app/Access"
import { useState, useTransition } from "react"
import Link from "@/lib/router/link"
import { RiAddLine, RiExternalLinkLine } from "@remixicon/react"
import { addResearchIdeas, addResearchKeywords } from "@/actions/research"
import { SERP_BLOCKS, safeWebUrl, type SerpBlock, type SerpBlockType } from "@/lib/dataforseo/types"
import { cx, focusRing } from "@/lib/utils"
import { StatusMessage, type Status } from "../StatusMessage"
import { bareUrl, compact, exploreHref, whole } from "./format"
import { ExportButton, quietButton, ReportTitle, Stat, type ReportProps } from "./shared"

/** Colour and rough height of each block on the page map. */
const LOOK: Record<SerpBlockType, { color: string; height: number; short: string }> = {
  ai_overview: { color: "var(--chart-2)", height: 54, short: "AI" },
  featured_snippet: { color: "#c4b5fd", height: 36, short: "Snip" },
  answer_box: { color: "#c4b5fd", height: 30, short: "Ans" },
  local_pack: { color: "#7dd3fc", height: 54, short: "Map" },
  people_also_ask: { color: "var(--chart-5)", height: 40, short: "Q" },
  organic: { color: "var(--dim)", height: 20, short: "" },
  paid: { color: "var(--chart-6)", height: 18, short: "Ad" },
  video: { color: "#f472b6", height: 40, short: "Vid" },
  images: { color: "#f472b6", height: 32, short: "Img" },
  top_stories: { color: "#fda4af", height: 40, short: "News" },
  shopping: { color: "#fdba74", height: 40, short: "Shop" },
  knowledge_graph: { color: "var(--fg-3)", height: 40, short: "Info" },
  related_searches: { color: "var(--muted)", height: 28, short: "Rel" },
  people_also_search: { color: "var(--muted)", height: 24, short: "Rel" },
  other: { color: "var(--line-strong)", height: 18, short: "" },
}

const host = (value: string | null | undefined) => {
  if (!value) return null
  try { return new URL(value).hostname.replace(/^www\./, "") } catch { return value.replace(/^www\./, "") }
}
const sameSite = (a: string | null | undefined, own: string) => {
  const h = host(a)
  return Boolean(h && (h === own || h.endsWith(`.${own}`)))
}

function Chips({ children }: { children: React.ReactNode }) {
  return <div className="mt-1 flex flex-wrap gap-1.5">{children}</div>
}
function Chip({ you, children, href }: { you?: boolean; children: React.ReactNode; href?: string }) {
  const style = cx("inline-flex max-w-72 items-center truncate rounded-full border px-2 py-px text-xs", you ? "border-blue-500/40 text-(--accent)" : "border-(--ink)/[0.08] text-(--fg-2)",
    href && "hover:border-(--ink)/20 hover:text-(--fg)", focusRing)
  return href ? <Link href={href} className={style}>{children}</Link> : <span className={style}>{children}</span>
}

export function SerpReport({ workspaceId, run, meta, refresh, ownDomain }: ReportProps & { ownDomain: string }) {
  const { input, result } = run
  const own = ownDomain.toLowerCase().replace(/^www\./, "")
  const [hover, setHover] = useState<number | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const [pending, startTransition] = useTransition()
  // Collections saved before October 2026 kept only the organic results.
  const blocks: SerpBlock[] = result.serp?.blocks ?? result.rows.map((row) => ({ type: "organic", rank: row.position ?? null, position: row.position, title: row.label, url: row.url, domain: host(row.url), description: row.description }))
  const mine = blocks.findIndex((b) => b.type === "organic" && sameSite(b.url ?? b.domain, own))
  const types = [...new Set(blocks.map((b) => b.type))]
  const questions = blocks.flatMap((b) => b.type === "people_also_ask" ? b.items ?? [] : [])
  const checkUrl = result.serp?.checkUrl ? safeWebUrl(result.serp.checkUrl) : null

  const run_ = (job: () => Promise<Status>) => startTransition(async () => setStatus(await job()))
  const addIdeas = (titles: string[]) => run_(() => addResearchIdeas(workspaceId, titles.map((title) => ({ title, keyword: input.target }))))

  function body(block: SerpBlock) {
    const items = block.items ?? []
    switch (block.type) {
      case "organic": case "paid": case "featured_snippet": case "answer_box": case "knowledge_graph":
        return <>
          <p className="truncate text-(--fg)" title={block.title ?? undefined}>{block.title ?? block.domain ?? "Untitled result"}</p>
          {block.url && <a href={safeWebUrl(block.url) ?? undefined} target="_blank" rel="noreferrer" className={cx("block truncate text-xs text-(--muted-2) hover:text-(--accent)", focusRing)}>{bareUrl(block.url)}</a>}
        </>
      case "ai_overview": {
        const cited = items.some((i) => sameSite(i.url ?? i.domain, own))
        return <>
          <p className="text-(--fg)">{items.length ? `Cites ${items.length} ${items.length === 1 ? "source" : "sources"}` : "No sources listed"}
            <span className={cx("ml-2 text-xs", cited ? "text-(--good-text)" : "text-(--bad-text)")}>{cited ? "You're cited" : "You're not cited"}</span></p>
          {items.length > 0 && <Chips>{items.map((i) => <Chip key={i.url ?? i.title} you={sameSite(i.url ?? i.domain, own)}>{host(i.url) ?? i.domain ?? i.title}</Chip>)}</Chips>}
        </>
      }
      case "local_pack":
        return <ul className="divide-y divide-(--line)">{items.map((place) => {
          const you = sameSite(place.url ?? place.domain, own)
          return <li key={place.title} className="flex min-h-8 items-center justify-between gap-3 text-[13px]">
            <span className="truncate text-(--fg-2)">{place.title}{you && <span className="ml-2 text-[11px] text-(--accent)">You</span>}</span>
            {place.rating != null && <span className="shrink-0 text-xs tabular-nums text-(--muted-2)">★ {place.rating.toFixed(1)}{place.votes != null && ` · ${whole(place.votes)} reviews`}</span>}
          </li>
        })}</ul>
      case "people_also_ask":
        return <ul className="divide-y divide-(--line)">{items.map((q) => <li key={q.title} className="flex min-h-8 items-center justify-between gap-3 text-[13px] text-(--fg-2)">
          <span className="min-w-0">{q.title}</span>
          <EditOnly pages={["/research", "/content"]}><button type="button" disabled={pending} onClick={() => addIdeas([q.title])} className={quietButton}><RiAddLine className="size-3.5" aria-hidden />Content board</button></EditOnly>
        </li>)}</ul>
      case "related_searches": case "people_also_search":
        return <Chips>{items.map((s) => <Chip key={s.title} href={exploreHref(input, "serp", s.title)}>{s.title}</Chip>)}</Chips>
      default:
        return <>
          {block.title && <p className="truncate text-(--fg)">{block.title}</p>}
          {items.length > 0 && <ul className="divide-y divide-(--line)">{items.slice(0, 6).map((i) => <li key={i.url ?? i.title} className="flex min-h-8 items-center justify-between gap-3 text-[13px]">
            <span className="truncate text-(--fg-2)" title={i.title}>{i.title}</span>
            {(i.domain ?? host(i.url)) && <span className="shrink-0 text-xs text-(--muted-2)">{i.domain ?? host(i.url)}</span>}
          </li>)}</ul>}
          {!block.title && !items.length && <p className="text-xs text-(--muted-2)">{block.rawType ? `Shown as "${block.rawType.replaceAll("_", " ")}"` : "No details"}</p>}
        </>
    }
  }

  return <div className="space-y-3">
    <ReportTitle title={input.target} meta={meta}>
      <EditOnly pages={["/research", "/keywords"]}>
      <button type="button" disabled={pending} className={quietButton} onClick={() => run_(() => addResearchKeywords(workspaceId, [{ keyword: input.target }]))}>
        <RiAddLine className="size-3.5" aria-hidden />Add to Keywords
      </button>
      </EditOnly>
      {checkUrl && <a href={checkUrl} target="_blank" rel="noreferrer" className={quietButton}><RiExternalLinkLine className="size-3.5" aria-hidden />Open in Google</a>}
      <ExportButton filename={`serp-${input.target.replace(/[^a-z0-9]+/gi, "-")}.csv`} context={[`Google results for ${input.target}`, meta]}
        headers={["Order", "Block", "Position", "Title", "Address"]}
        rows={() => blocks.map((b, i) => [i + 1, SERP_BLOCKS[b.type], b.position, b.title ?? (b.items ?? []).map((x) => x.title).join("; "), b.url])} />
      {refresh}
    </ReportTitle>
    {status && <StatusMessage state={status} className="text-xs" />}

    <section className="card">
      <div className="flex flex-wrap items-end gap-x-9 gap-y-4 px-5 pt-4 pb-4">
        <Stat label="Your position" value={mine >= 0 ? <span className="text-(--accent)">{blocks[mine].position ?? "-"}</span> : "Not in the top 10"} />
        {mine >= 0 && <Stat label="Blocks above you" value={whole(mine)} />}
        {result.serp?.resultsCount != null && <Stat label="Results" value={compact(result.serp.resultsCount)} />}
        <div className="min-w-0 flex-[1_1_280px]">
          <p className="text-xs text-(--muted-2)">On this page</p>
          <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1">{types.map((t) => <span key={t} className="inline-flex items-center gap-1.5 text-xs text-(--fg-2)">
            <span className="size-2 rounded-[2px]" style={{ background: LOOK[t].color }} />{SERP_BLOCKS[t]}
          </span>)}</div>
        </div>
        {questions.length > 1 && <EditOnly pages={["/research", "/content"]}><button type="button" disabled={pending} onClick={() => addIdeas(questions.map((q) => q.title))} className={quietButton}>
          <RiAddLine className="size-3.5" aria-hidden />Add {questions.length} questions to content board
        </button></EditOnly>}
      </div>

      <div className="grid border-t border-(--line) md:grid-cols-[132px_minmax(0,1fr)]">
        <div className="hidden border-r border-(--line) py-4 pr-4 pl-5 md:block">
          <p className="mb-2 text-[11px] text-(--dim)">Page, top to bottom</p>
          <ol className="sticky top-3 grid gap-[3px]" aria-hidden>
            {blocks.map((b, i) => {
              const you = i === mine
              return <li key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                onClick={() => document.getElementById(`serp-block-${i}`)?.scrollIntoView({ block: "center", behavior: "smooth" })}
                className={cx("flex cursor-pointer items-center rounded px-1.5 text-[10.5px] outline outline-1 outline-offset-1 transition-[outline-color]", hover === i ? "outline-(--fg-2)" : "outline-transparent",
                  you || b.type !== "organic" ? "text-(--on-accent)" : "text-(--fg-2)")}
                style={{ height: LOOK[b.type].height, background: you ? "var(--accent)" : LOOK[b.type].color }}>
                {b.type === "organic" ? `${b.position ?? ""}${you ? " You" : ""}` : LOOK[b.type].short}
              </li>
            })}
          </ol>
        </div>
        <ol className="min-w-0">
          {blocks.map((b, i) => {
            const you = i === mine
            const page = b.type === "organic" && b.url ? safeWebUrl(b.url) : null
            return <li key={i} id={`serp-block-${i}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
              className={cx("grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-(--line) px-5 py-3 last:border-b-0 sm:grid-cols-[28px_120px_minmax(0,1fr)_auto]",
                you ? "bg-blue-500/[0.05]" : hover === i && "bg-(--ink)/[0.02]")}>
              <span className="pt-0.5 font-mono text-xs text-(--dim)">{i + 1}</span>
              <span className="inline-flex items-center gap-1.5 self-start pt-0.5 text-xs whitespace-nowrap text-(--fg-2)">
                <span className="size-2 shrink-0 rounded-[2px]" style={{ background: you ? "var(--accent)" : LOOK[b.type].color }} />
                {b.type === "organic" ? `Organic #${b.position ?? "?"}` : SERP_BLOCKS[b.type]}
                {you && <span className="text-[11px] text-(--accent)">You</span>}
              </span>
              <div className="col-start-2 min-w-0 sm:col-start-auto">{body(b)}</div>
              <div className="col-start-2 flex items-start justify-start gap-0.5 sm:col-start-auto sm:justify-end">
                {page && <>
                  <Link href={exploreHref(input, "keywords", page)} className={quietButton}>Keywords</Link>
                  <Link href={exploreHref(input, "backlinks", page)} className={quietButton}>Backlinks</Link>
                </>}
              </div>
            </li>
          })}
        </ol>
      </div>
      {blocks.length === 0 && <p className="px-5 py-10 text-center text-sm text-(--muted-2)">Google returned no results for this keyword and market.</p>}
    </section>
  </div>
}
