import { createHash } from "node:crypto"
import { cached, invalidateTag } from "@/server/cache"
import type {
  PerformanceRequest,
  PerformanceResponse,
  QueryPerformance,
} from "@/lib/performanceData"

export function performanceCacheTag(ownerEmail: string, workspaceId: string) {
  return `gsc-performance:${createHash("sha256")
    .update(JSON.stringify([ownerEmail, workspaceId]))
    .digest("hex")}`
}
export function performanceCacheScope(input: {
  ownerEmail: string
  workspaceId: string
  property: string
  refreshToken: string
}) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        input.ownerEmail,
        input.workspaceId,
        input.property,
        input.refreshToken,
      ])
    )
    .digest("hex")
}

const inFlight = new Map<string, Promise<PerformanceResponse>>()
export function deduplicatePerformanceQuery(
  scope: string,
  query: QueryPerformance
): QueryPerformance {
  return (request) => {
    const key = JSON.stringify([scope, request])
    const pending = inFlight.get(key)
    if (pending) return pending
    const result = query(request)
    inFlight.set(key, result)
    const clear = () => {
      if (inFlight.get(key) === result) inFlight.delete(key)
    }
    void result.then(clear, clear)
    return result
  }
}

/** Only provider responses are cached. Authorization always runs before this helper. */
export function cachedPerformanceQuery(
  scope: string,
  tag: string,
  query: QueryPerformance
): QueryPerformance {
  const cachedQuery = cached(
    async (request: PerformanceRequest): Promise<PerformanceResponse> =>
      query(request),
    ["gsc-performance-v2", scope],
    { revalidate: 300, tags: [tag] }
  )
  return deduplicatePerformanceQuery(scope, (request) => cachedQuery(request))
}
export function invalidatePerformanceCache(
  ownerEmail: string,
  workspaceId: string
) {
  invalidateTag(performanceCacheTag(ownerEmail, workspaceId))
}
