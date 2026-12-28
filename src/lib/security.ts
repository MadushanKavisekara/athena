import "@tanstack/react-start/server-only"
import { createHash, timingSafeEqual } from "node:crypto"
import { appOrigin } from "./appOrigin"

/** Hash both strings to fixed lengths before comparing a bearer secret. */
export function verifyCronSecret(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) return false
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest()
  const supplied = createHash("sha256").update(request.headers.get("authorization") ?? "").digest()
  return timingSafeEqual(expected, supplied)
}

export function assertProductionSecurity() {
  if (process.env.NODE_ENV !== "production") return
  appOrigin()
  if (Buffer.byteLength(process.env.SESSION_SECRET ?? "") < 32 ||
      Buffer.from(process.env.OAUTH_TOKEN_ENCRYPTION_KEY ?? "", "base64").length !== 32 ||
      !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    throw new Error("Configure this installation's own sign-in and encryption secrets.")
  }
  if (Object.keys(process.env).some((key) => /^NEXT_PUBLIC_.*(?:SECRET|PASSWORD|TOKEN|DATABASE|DIRECT_URL|API_KEY|PRIVATE_KEY)/i.test(key))) {
    throw new Error("Private secrets must not use public environment variables.")
  }
}

/** Shown when someone tries to update, audit or check a sample website. */
export const SAMPLE_SITE_MESSAGE = "This is a sample website, so it isn't updated."

/** Never pass raw provider, database or network exceptions to logs or browsers. */
export function safeErrorMessage(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : ""
  // Retain useful messages authored by Athena, without arbitrary provider text.
  const safe = /^(?:Workspace not found\.|This is a sample website, so it isn't updated\.|Choose a (?:Search Console|Analytics|Bing) property before syncing\.|Choose a Search Console property in Settings, Integrations first\.|Reconnect Google in Settings, Integrations\.|Add your Bing API key in Settings, Integrations before syncing\.|Connect PostHog in Settings, Integrations before syncing\.|PostHog (?:didn't accept the API key\. Create a personal API key in PostHog, Settings, Personal API keys|can't find that project\. Check the project ID in PostHog, Settings, Project|is busy right now\. It will be tried again at the next update|didn't answer\. Check the connection and try again)\.|This PostHog key can't run queries\. Give it the Query Read permission, or create a new key with it\.|This PostHog key can't open recordings\. Give it the Session recording Read permission, or create a new key with it\.|This recording (?:isn't ready yet\. New ones take a few minutes to appear|is too long to play here\. Open it in PostHog instead)\.|(?:GSC|GA4|Bing|PostHog) (?:is already syncing|is not configured)\.|Google access expired or was revoked\. Reconnect Google\.|Athena can't read its saved Google permission\. Press Connect Google once to renew it\.|Google authorization (?:expired|could not be verified)\.|The signed-in account changed\. Start the connection again\.|Only public HTTP or HTTPS websites on standard ports can be checked\.|The website (?:response is too large to check|redirects too many times|returned an invalid response)\.)$/
  return safe.test(message) ? message : fallback
}
