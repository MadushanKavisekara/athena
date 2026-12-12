import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { leadIn } from "@/components/app/Sparkline"
import { getBingAiSummary } from "@/db/bingAi"
import { getActiveWorkspace } from "@/lib/workspace"
import { resolveFilters } from "@/lib/searchParams"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { bucketSeries, chooseBucket, seriesValues } from "@/lib/series"
import { subDays } from "date-fns"
import { describeComparison, toISO, shortComparison } from "@/lib/dates"
import { METRIC_BY_KEY } from "@/lib/constants"
import {
  getMatrix,
  toSeries,
  aggregate,
  missingDays,
  sourcesFor,
  getAnnotations,
  getAiBreakdown,
  getAiSeries,
  getAiCitations,
} from "@/db/queries"
import { AiSearchPage } from "@/components/app/pages/AiSearchPage"
import { allQuestions, getAiCheckSchedule } from "@/db/aiTracker"
import { getSeoSummary } from "@/db/seoResearch"
import { currentUser } from "@/lib/auth/users"
import { estimateCost } from "@/lib/dataforseo/types"

/** Assistant brand colours don't map onto the chart palette, so pick by hand. */
const loadAiSearch = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const filters = resolveFilters(params)
    const { workspace } = await getActiveWorkspace()
    if (!workspace) return null

    const bingUpload = typeof params.bingUpload === "string" ? params.bingUpload : undefined
    const user = await currentUser()
    const [current, previous, organic, annotations, breakdown, aiSeries, citations, bingAi, questions, schedule, research] =
      await Promise.all([
        getMatrix(workspace.id, filters.range, "ai_search"),
        getMatrix(workspace.id, filters.compare, "ai_search"),
        getMatrix(workspace.id, filters.range, "organic_search"),
        getAnnotations(workspace.id, filters.range),
        getAiBreakdown(workspace.id, filters.range),
        getAiSeries(workspace.id, filters.range),
        getAiCitations(workspace.id),
        getBingAiSummary(workspace.id, bingUpload),
        allQuestions(workspace.id),
        getAiCheckSchedule(workspace.id),
        user ? getSeoSummary({ workspaceId: workspace.id, ownerEmail: user.email }) : null,
      ])

    const KEYS = ["ai_sessions", "ai_engaged_sessions", "ai_conversions"]
    const totals = Object.fromEntries(KEYS.map((k) => [k, aggregate(current, k)]))
    const prevTotals = Object.fromEntries(
      KEYS.map((k) => [k, aggregate(previous, k)]),
    )
    const organicSessions = aggregate(organic, "sessions")

    const currentSeries = toSeries(current, KEYS, filters.range)
    const previousSeries = toSeries(previous, KEYS, filters.compare)
    const bucket = chooseBucket(filters.spanDays)

    // Only chart assistants that actually appeared, so the legend stays honest.
    const activeSources = breakdown
      .filter((b) => b.sessions > 0)
      .map((b) => b.aiSource)
    const stackedData = bucketSeries(aiSeries, activeSources, bucket)

    const kpi = (key: string) => {
      const def = METRIC_BY_KEY[key]
      const { sources, hasOverride } = sourcesFor(current, key)
      return {
        label: def?.label ?? key,
        help: def?.help,
        current: totals[key],
        previous: prevTotals[key],
        sources,
        hasOverride,
        sparkline: missingDays(current, key, filters.range).length
          ? undefined
          : missingDays(previous, key, filters.compare).length || filters.compareMode !== "previous"
            ? seriesValues(currentSeries, key)
            // The days just before the range, so the smoothed line has a full
            // week behind its first point.
            : [...seriesValues(previousSeries, key).slice(-leadIn(7)), ...seriesValues(currentSeries, key)],
        missing: missingDays(current, key, filters.range).length,
        comparisonMissing: missingDays(previous, key, filters.compare).length,
        format: def?.format,
        comparedWith: shortComparison(filters.range, filters.compareMode),
        color: "violet" as const,
      }
    }

    const share =
      organicSessions + totals.ai_sessions > 0
        ? totals.ai_sessions / (organicSessions + totals.ai_sessions)
        : 0

    return {
      filters,
      workspaceId: workspace.id,
      totals,
      kpis: {
        ai_sessions: kpi("ai_sessions"),
        ai_engaged_sessions: kpi("ai_engaged_sessions"),
        ai_conversions: kpi("ai_conversions"),
      },
      shareUnavailable:
        missingDays(current, "ai_sessions", filters.range).length > 0 ||
        missingDays(organic, "sessions", filters.range).length > 0,
      share,
      comparison: describeComparison(
        filters.range,
        filters.compare,
        filters.compareMode,
      ),
      activeSources,
      stackedData,
      annotations: annotations.map((a) => ({
        id: a.id,
        date: a.date,
        title: a.title,
        type: a.type,
      })),
      breakdown,
      tracker: {
        workspaceId: workspace.id,
        domain: workspace.domain,
        today: toISO(new Date()),
        questions,
        citations,
        schedule,
        answerMicros: research?.connected ? estimateCost(research.prices.ai_answers, 1) : null,
      },
      bingAi,
      today: toISO(new Date()),
      bingDefaultFrom: toISO(subDays(new Date(), 30)),
      bingDefaultTo: toISO(subDays(new Date(), 1)),
    }
  })

export type AiSearchPageData = Awaited<ReturnType<typeof loadAiSearch>>

export const Route = createFileRoute("/_main/ai-search")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadAiSearch({ data: deps }),
  head: () => pageTitle("AI Search"),
  pendingComponent: () => (
    <PageSkeleton title="AI Search" filters sections={["kpis", "chart-side"]} />
  ),
  component: AiSearchPageRoute,
})

function AiSearchPageRoute() {
  return <AiSearchPage data={Route.useLoaderData()} />
}
