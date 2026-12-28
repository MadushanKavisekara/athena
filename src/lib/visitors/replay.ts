import "@tanstack/react-start/server-only"
import { decompressSync, strFromU8, strToU8 } from "fflate"
import { POSTHOG_ERRORS, POSTHOG_HOSTS, type PostHogCredentials } from "@/lib/posthog/api"

/**
 * Fetches one recording from PostHog and turns it into plain rrweb events the
 * browser can play. Nothing is saved, and the recording never gets a public
 * address. https://posthog.com/docs/session-replay/snapshot-api
 */
export type ReplayEvent = { type: number; timestamp: number; data: unknown }

export const REPLAY_ERRORS = {
  scope: "This PostHog key can't open recordings. Give it the Session recording Read permission, or create a new key with it.",
  empty: "This recording isn't ready yet. New ones take a few minutes to appear.",
  large: "This recording is too long to play here. Open it in PostHog instead.",
} as const

const MAX_BYTES = 40_000_000
const FULL = 2, INCREMENTAL = 3

const unzip = (value: unknown) => (typeof value === "string" ? JSON.parse(strFromU8(decompressSync(strToU8(value, true)))) : value)

/** PostHog's recorder squeezes the heavy parts of an event (cv "2024-10"). */
function expand(event: ReplayEvent & { cv?: string }): ReplayEvent {
  const { type, timestamp, data, cv } = event
  if (cv !== "2024-10") return { type, timestamp, data }
  try {
    if (type === FULL) return { type, timestamp, data: unzip(data) }
    if (type === INCREMENTAL && data && typeof data === "object") {
      const packed = data as Record<string, unknown>
      const parts = ["adds", "removes", "texts", "attributes"].filter((key) => typeof packed[key] === "string")
      return { type, timestamp, data: { ...packed, ...Object.fromEntries(parts.map((key) => [key, unzip(packed[key])])) } }
    }
  } catch {
    // One damaged step should not stop the whole recording.
  }
  return { type, timestamp, data }
}

function readLines(text: string): ReplayEvent[] {
  return text.split("\n").flatMap((line) => {
    if (!line.trim()) return []
    try {
      const parsed = JSON.parse(line)
      if (Array.isArray(parsed)) return parsed[1] && typeof parsed[1] === "object" ? [parsed[1]] : []
      if (Array.isArray(parsed?.data)) return parsed.data
      return parsed && typeof parsed === "object" && "type" in parsed ? [parsed] : []
    } catch {
      return []
    }
  })
}

export async function loadReplay(credentials: PostHogCredentials, sessionId: string): Promise<ReplayEvent[]> {
  const base = `${POSTHOG_HOSTS[credentials.region]}/api/environments/${encodeURIComponent(credentials.projectId)}/session_recordings/${encodeURIComponent(sessionId)}/snapshots`
  const get = async (query: string) => {
    let response: Response
    try {
      response = await fetch(`${base}?${query}`, { headers: { Authorization: `Bearer ${credentials.apiKey}` }, signal: AbortSignal.timeout(60_000) })
    } catch {
      throw new Error(POSTHOG_ERRORS.failed)
    }
    if (response.ok) return response
    if (response.status === 401) throw new Error(POSTHOG_ERRORS.key)
    if (response.status === 403) throw new Error(REPLAY_ERRORS.scope)
    if (response.status === 404) throw new Error(REPLAY_ERRORS.empty)
    throw new Error(response.status === 429 ? POSTHOG_ERRORS.busy : POSTHOG_ERRORS.failed)
  }

  const { sources = [] } = (await (await get("blob_v2=true")).json()) as { sources?: { source: string; blob_key: string }[] }
  const keys = sources.filter((s) => s.source === "blob_v2").map((s) => Number(s.blob_key)).filter(Number.isFinite).sort((a, b) => a - b)
  if (!keys.length) throw new Error(REPLAY_ERRORS.empty)

  const events: ReplayEvent[] = []
  let bytes = 0
  // Ten parts at a time: PostHog allows twenty, smaller answers come sooner.
  for (let i = 0; i < keys.length; i += 10) {
    const part = keys.slice(i, i + 10)
    const text = await (await get(`source=blob_v2&start_blob_key=${part[0]}&end_blob_key=${part.at(-1)}`)).text()
    bytes += text.length
    if (bytes > MAX_BYTES) throw new Error(REPLAY_ERRORS.large)
    events.push(...readLines(text))
  }
  const played = events
    .filter((event) => typeof event?.timestamp === "number" && typeof event.type === "number")
    .map(expand)
    .sort((a, b) => a.timestamp - b.timestamp)
  if (played.length < 2) throw new Error(REPLAY_ERRORS.empty)
  return played
}
