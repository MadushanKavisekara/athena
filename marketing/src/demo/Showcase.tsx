// The features: one row per feature, alternating sides. The words sit on
// one side; on the other, the real piece of the app on Brightpath's sample
// data, set on a soft block and running off its edge like a cropped shot.
import type { CSSProperties, ReactNode } from "react"
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { Panel } from "@/components/app/Panel"
import { KpiCard } from "@/components/app/KpiCard"
import { AiSessionsPanel } from "@/components/app/OverviewBody"
import { formatters } from "@/lib/format"
import { TargetKeywordTable } from "@/components/app/TargetKeywords"
import { ContentBoard } from "@/components/app/ContentBoard"
import { AuditPagesTable } from "@/components/app/audit/AuditPagesTable"
import type { OverviewPageData } from "@/routes/_main/index"
import type { KeywordTargetsPageData } from "@/routes/_main/keywords/index"
import type { ContentPageData } from "@/routes/_main/content"
import type { AuditsPageData } from "@/routes/_main/audits/index"
import { loadSample } from "./sample"
import { FigmaCursor, Reveal } from "./Reveal"

const [overview, keywords, content, audits] = (await Promise.all([
  loadSample<OverviewPageData>("/"),
  loadSample<KeywordTargetsPageData>("/keywords"),
  loadSample<ContentPageData>("/content"),
  loadSample<AuditsPageData>("/audits"),
])) as [
  NonNullable<OverviewPageData>,
  NonNullable<KeywordTargetsPageData>,
  NonNullable<ContentPageData>,
  NonNullable<AuditsPageData>,
]

type Feature = {
  id: string
  label: string
  /** The feature's colour, from the app's own chart colours. */
  color: string
  textColor: string
  title: string
  points: string[]
  /** "fit": the piece fills the block with even space around it (cards).
   *  A number: the piece's width, wider than the block, so it runs off the
   *  edge (tables, the board). */
  width: number | "fit"
  /** What sits behind the piece: the app's page colour (for the board) or
   *  nothing, when the piece brings its own card. */
  surface: "bg" | "none"
  stage: () => ReactNode
  /** Where the Figma cursor sits over the picture, in %. */
  cursorAt: [number, number]
}



const comparedWith = "the previous 28 days"

/** The Overview's four number cards, as the app draws them. */
function SearchStage() {
  const { kpis, totals } = overview
  return (
    <div className="grid grid-cols-2 gap-3.5">
      <KpiCard {...kpis.clicks} href={undefined} comparedWith={comparedWith} value={formatters.number(totals.clicks)} />
      <KpiCard {...kpis.impressions} href={undefined} comparedWith={comparedWith} value={formatters.compact(totals.impressions)} format="compact" />
      <KpiCard {...kpis.ctr} href={undefined} comparedWith={comparedWith} value={formatters.percent(totals.ctr)} />
      <KpiCard
        {...kpis.position}
        href={undefined}
        comparedWith={comparedWith}
        value={formatters.position(totals.position)}
        changeMode="absolute"
        changeFormat={(n) => `${n.toFixed(1)} places`}
      />
    </div>
  )
}

const FEATURES: Feature[] = [
  {
    id: "search",
    label: "Search performance",
    color: "var(--accent)",
    textColor: "var(--accent)",
    title: "Your search numbers, at a glance.",
    points: ["Clicks, impressions, CTR and position", "Every number next to last period's", "Up to 16 months of history on day one"],
    width: "fit",
    surface: "none",
    stage: SearchStage,
    cursorAt: [62, 44],
  },
  {
    id: "ai",
    label: "AI search",
    color: "var(--chart-2)",
    textColor: "var(--chart-2-text)",
    title: "Know when AI recommends you.",
    points: ["Visits from ChatGPT, Perplexity, Gemini, Claude and more", "Athena asks four assistants your customers' questions every week", "See whether Google's AI Overviews cite your pages"],
    width: "fit",
    surface: "none",
    stage: () => {
      const { totals, kpis, aiBySource, shareMissing } = overview
      const share = totals.sessions + totals.ai_sessions > 0 ? totals.ai_sessions / (totals.sessions + totals.ai_sessions) : 0
      return (
        <AiSessionsPanel
          total={totals.ai_sessions}
          kpi={kpis.ai_sessions}
          bySource={aiBySource}
          share={shareMissing ? null : share}
          comparedWith={comparedWith}
        />
      )
    },
    cursorAt: [66, 36],
  },
  {
    id: "keywords",
    label: "Keyword targets",
    color: "var(--chart-6)",
    textColor: "var(--chart-6-text)",
    title: "Every keyword you're going after.",
    points: ["The page that ranks for each one", "How far it moved since yesterday", "Turn any keyword into a post"],
    width: 820,
    surface: "none",
    stage: () => (
      <Panel title="Target keywords" bodyClassName="p-0">
        <TargetKeywordTable rows={keywords.rows} workspaceId={keywords.workspaceId} clusters={keywords.clusters} />
      </Panel>
    ),
    cursorAt: [30, 52],
  },
  {
    id: "board",
    label: "Writing board",
    color: "var(--chart-5)",
    textColor: "var(--chart-5-text)",
    title: "Posts, from idea to live.",
    points: ["Every card tied to the keyword it targets", "Blocked and late posts stand out", "Drag a card. It's the real board."],
    width: 900,
    surface: "bg",
    stage: () => (
      <div className="p-4">
        <ContentBoard
          items={content.items}
          workspaceId={content.workspaceId}
          defaultDate={content.defaultDate}
          keywordOptions={content.keywordOptions}
        />
      </div>
    ),
    cursorAt: [33, 38],
  },
  {
    id: "audits",
    label: "Site audits",
    color: "var(--chart-3)",
    textColor: "var(--chart-3-text)",
    title: "A weekly check of every page.",
    points: ["Fixes sorted by how much they matter", "A score per page, and what changed", "Tick fixes off as you go"],
    width: 820,
    surface: "none",
    stage: () =>
      audits.report ? (
        <Panel title="Pages" bodyClassName="p-0">
          <AuditPagesTable rows={audits.report.view.rows} runId={audits.report.runId} />
        </Panel>
      ) : null,
    cursorAt: [22, 44],
  },
]

function Check({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 16 16" className="mt-[3px] size-4 shrink-0" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill={color} />
      <path d="M4.8 8.3 7 10.4 11.2 6" fill="none" stroke="white" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Features() {
  return (
    <div className="space-y-28 sm:space-y-36">
      {FEATURES.map((feature, i) => {
        const flip = i % 2 === 1
        return (
          <section
            key={feature.id}
            aria-labelledby={`feature-${feature.id}`}
            className={`grid items-center gap-10 lg:gap-16 ${flip ? "lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]"}`}
          >
            <div className={flip ? "lg:order-2 lg:pl-4" : "lg:pr-4"}>
              <Reveal>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold"
                  style={{ color: feature.textColor, background: `color-mix(in srgb, ${feature.color} 14%, transparent)` }}
                >
                  <span className="size-1.5 rounded-full" style={{ background: feature.color }} />
                  {feature.label}
                </span>
              </Reveal>
              <Reveal delay={0.05}>
                <h3
                  id={`feature-${feature.id}`}
                  className="mt-5 max-w-[420px] text-[28px] leading-[1.2] font-medium tracking-[-0.022em] text-balance text-(--fg) sm:text-[32px]"
                >
                  {feature.title}
                </h3>
              </Reveal>
              <ul className="mt-6 space-y-3">
                {feature.points.map((point, p) => (
                  <li key={point}>
                    <Reveal delay={0.1 + p * 0.05} className="flex gap-2.5 text-[15px] leading-[1.5] text-(--fg-2)">
                      <Check color={feature.color} />
                      {point}
                    </Reveal>
                  </li>
                ))}
              </ul>
            </div>

            <Reveal
              anim="pop"
              className={`feature-visual ${flip ? "lg:order-1" : ""}`}
              style={{ "--tint": feature.color } as CSSProperties}
            >
              <div
                className={
                  feature.width === "fit"
                    ? "feature-shot-fit"
                    : `feature-shot ${feature.surface === "none" ? "feature-shot-bare" : ""}`
                }
                style={
                  feature.width === "fit"
                    ? undefined
                    : { width: feature.width, background: feature.surface === "bg" ? "var(--bg)" : "transparent" }
                }
              >
                {feature.stage()}
              </div>
              <Reveal
                anim="cursor"
                delay={0.4}
                className="pointer-events-none absolute z-10"
                style={{ left: `${feature.cursorAt[0]}%`, top: `${feature.cursorAt[1]}%` }}
              >
                <FigmaCursor />
              </Reveal>
            </Reveal>
          </section>
        )
      })}
    </div>
  )
}

const router = createRouter({
  routeTree: createRootRoute({ component: Features }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
  scrollRestoration: () => false,
})
await router.load()
// The page arrives already drawn: tell the router, so it picks up that
// drawing instead of starting again (as it does in the app).
if (typeof document !== "undefined") Object.assign(router, { ssr: { manifest: undefined } })

export default function Showcase() {
  return (
    <div className="demo-root">
      <RouterProvider router={router} />
    </div>
  )
}
