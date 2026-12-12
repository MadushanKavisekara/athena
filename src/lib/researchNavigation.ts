import type { ResearchKind } from "./dataforseo/types"

export const RESEARCH_PAGES = [
  { id: "keywords", label: "Keywords", name: "Keyword Explorer", href: "/research/keywords", title: "Find ranked keywords", description: "See the keywords a domain or page ranks for, with estimated volume and difficulty." },
  { id: "competitors", label: "Competitors", name: "Competitor Explorer", href: "/research/competitors", title: "Discover competing domains", description: "Find domains that rank for the same keywords as your website." },
  { id: "backlinks", label: "Backlinks", name: "Backlink Explorer", href: "/research/backlinks", title: "Explore incoming links", description: "Inspect referring pages, linked pages and anchor text for a domain or URL." },
  { id: "ai_visibility", label: "AI visibility", name: "AI Visibility", href: "/research/ai-visibility", title: "See how AI answers mention a site", description: "How often ChatGPT and Google's AI Overviews mention a domain, the questions behind those answers and the sites cited alongside it." },
  { id: "serp", label: "SERP", name: "SERP Explorer", href: "/research/serp", title: "Check search results", description: "See the organic Google results for a keyword in your chosen market and device." },
  { id: "saved", label: "Saved research", name: "Saved Research", href: "/research/saved", title: "Saved research", description: "Revisit collections and saved views without making a provider request." },
] as const

export type ResearchPageId = ResearchKind | "saved"

/** The address of a research tool. Most match their id; AI Visibility uses a dash. */
export const researchPath = (kind: string) =>
  RESEARCH_PAGES.find((page) => page.id === kind)?.href ?? `/research/${kind}`

export function resolveLegacyResearchPage(params: { kind?: unknown; view?: unknown; run?: unknown }): ResearchPageId {
  if (params.view === "saved") return "saved"
  if (RESEARCH_PAGES.some((page) => page.id !== "saved" && page.id === params.kind)) return params.kind as ResearchKind
  return typeof params.run === "string" ? "saved" : "keywords"
}
