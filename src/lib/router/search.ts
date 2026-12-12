import type { SearchParams } from "@/lib/searchParams"

/**
 * Pages read their search params as plain strings (see parseSearch in
 * src/router.tsx). Use as a route's validateSearch so the loader receives
 * them unchanged.
 */
export function plainSearch(search: Record<string, unknown>): SearchParams {
  return search as SearchParams
}

/** Passes a server function's input through untouched (it is checked inside). */
export function searchInput(params: SearchParams) {
  return params
}
