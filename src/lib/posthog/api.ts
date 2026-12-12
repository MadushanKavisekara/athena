/**
 * A small client for PostHog Cloud's query API. Only the two cloud regions are
 * allowed, so a saved address can never point the server somewhere private.
 */
export const POSTHOG_HOSTS = {
  us: "https://us.posthog.com",
  eu: "https://eu.posthog.com",
} as const

export type PostHogRegion = keyof typeof POSTHOG_HOSTS

export type PostHogCredentials = {
  region: PostHogRegion
  projectId: string
  apiKey: string
}

type QueryResponse = {
  results?: unknown[][]
  columns?: string[]
  error?: string
  detail?: string
}

/** The messages people see. Kept here so the sync and the form agree. */
export const POSTHOG_ERRORS = {
  key: "PostHog didn't accept the API key. Create a personal API key in PostHog, Settings, Personal API keys.",
  scope: "This PostHog key can't run queries. Give it the Query Read permission, or create a new key with it.",
  project: "PostHog can't find that project. Check the project ID in PostHog, Settings, Project.",
  busy: "PostHog is busy right now. It will be tried again at the next update.",
  failed: "PostHog didn't answer. Check the connection and try again.",
} as const

export function isPostHogRegion(value: unknown): value is PostHogRegion {
  return value === "us" || value === "eu"
}

/** Runs one HogQL query and returns rows keyed by column name. */
export async function runHogQL(
  credentials: PostHogCredentials,
  query: string,
  name = "athena",
): Promise<Record<string, unknown>[]> {
  const url = `${POSTHOG_HOSTS[credentials.region]}/api/projects/${encodeURIComponent(credentials.projectId)}/query/`
  let response: Response
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: { kind: "HogQLQuery", query }, name }),
      signal: AbortSignal.timeout(60_000),
    })
  } catch {
    throw new Error(POSTHOG_ERRORS.failed)
  }
  if (!response.ok) throw new Error(readableError(response.status, await response.text().catch(() => "")))
  const body = (await response.json()) as QueryResponse
  const columns = body.columns ?? []
  return (body.results ?? []).map((row) =>
    Object.fromEntries(columns.map((column, index) => [column, row[index]])),
  )
}

function readableError(status: number, body: string) {
  if (status === 401 || /invalid_personal_api_key|authentication_failed/i.test(body)) return POSTHOG_ERRORS.key
  if (status === 403) return POSTHOG_ERRORS.scope
  if (status === 404) return POSTHOG_ERRORS.project
  if (status === 429) return POSTHOG_ERRORS.busy
  return POSTHOG_ERRORS.failed
}

/** A HogQL string literal. Only plain host names reach here, but quote anyway. */
export function hogqlString(value: string) {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`
}
