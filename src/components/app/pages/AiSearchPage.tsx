import { Notice } from "@/components/app/Notice"
import { PageHeader } from "@/components/app/PageHeader"
import { EmptyState, Panel } from "@/components/app/Panel"
import { KpiCard, StatCard } from "@/components/app/KpiCard"
import { KpiRow } from "@/components/app/KpiRow"
import { TimeSeriesChart } from "@/components/app/TimeSeriesChart"
import { AiSourceBreakdown } from "@/components/app/AiSourceBreakdown"
import { CitationTracker } from "@/components/app/CitationTracker"
import { BingAiPanel } from "@/components/app/BingAiPanel"
import { formatters } from "@/lib/format"
import { AI_SOURCES } from "@/lib/constants"
import type { PaletteKey } from "@/lib/chartTheme"
import type { AiSearchPageData } from "@/routes/_main/ai-search"

const SERIES_COLOR: Record<string, PaletteKey> = {
  chatgpt: "emerald",
  perplexity: "cyan",
  gemini: "blue",
  claude: "amber",
  copilot: "violet",
  grok: "gray",
  other: "gray",
}

export function AiSearchPage({ data }: { data: AiSearchPageData }) {
  if (!data) return null
  const {
    filters, workspaceId, totals, kpis, shareUnavailable, share, comparison, activeSources,
    stackedData, annotations, breakdown, tracker, bingAi, bingDefaultFrom, bingDefaultTo,
  } = data

  return (
    <>
      <PageHeader title="AI Search" filters={filters} />

      <Notice title="These figures are a floor, not a total" className="mb-4">
        Only visits that arrive with a known AI assistant as the referrer are
        counted. Others can show up as Direct in GA4.{" "}
        <details className="inline">
          <summary className="inline cursor-pointer text-(--fg-2) underline decoration-(--line-strong) underline-offset-2 hover:text-(--fg)">
            Why
          </summary>
          <span className="mt-2 block">
            This page spots assistants by the website a visit came from, using
            the list in Settings, AI search. GA4 has its own AI Assistant
            channel, but Google maintains its rules separately. Treat these
            numbers as visits we can identify, not every visit influenced by AI.
          </span>
        </details>
      </Notice>

      <KpiRow caption={`Each figure compared with ${comparison}`}>
        <KpiCard
          {...kpis.ai_sessions}
          value={formatters.number(totals.ai_sessions)}
        />
        <KpiCard
          {...kpis.ai_engaged_sessions}
          value={formatters.number(totals.ai_engaged_sessions)}
        />
        <KpiCard
          {...kpis.ai_conversions}
          value={formatters.number(totals.ai_conversions)}
        />
        <StatCard
          label="Share of search traffic"
          value={shareUnavailable ? "Unavailable" : formatters.percent(share, 1)}
          help="AI sessions divided by AI plus organic sessions from GA4. Both need complete coverage."
        />
      </KpiRow>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Sessions by assistant"
        >
          {activeSources.length === 0 ? (
            <EmptyState
              title="No AI visits in this range"
              description="Visits from ChatGPT, Perplexity, Gemini and others appear here once Google Analytics 4 records them."
            />
          ) : (
          <TimeSeriesChart
            data={stackedData}
            series={activeSources.map((id) => ({
              key: id,
              label: AI_SOURCES.find((s) => s.id === id)?.name ?? id,
              color: SERIES_COLOR[id] ?? "gray",
            }))}
            annotations={annotations}
            format="compact"
            stacked
            height={300}
          />
          )}
        </Panel>

        <Panel title="Assistant split">
          <AiSourceBreakdown rows={breakdown} headlineSessions={totals.ai_sessions} />
        </Panel>
      </div>

      <CitationTracker data={tracker} />

      <BingAiPanel
        workspaceId={workspaceId}
        view={bingAi}
        defaultFrom={bingDefaultFrom}
        defaultTo={bingDefaultTo}
      />
    </>
  )
}
