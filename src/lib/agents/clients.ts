import "@tanstack/react-start/server-only"
import { z } from "zod"
import { signValue, validSignature } from "@/lib/google/crypto"
import { publicFetch } from "@/lib/publicFetch"

/**
 * The AI apps that ask to connect. An app says who it is in one of two ways:
 * an https address where it publishes its name and return addresses (Claude
 * and most current apps), or by registering with Athena first. A registration
 * isn't stored: the id handed back carries the details, signed by Athena.
 */
export type AgentClient = {
  id: string
  name: string
  redirectUris: string[]
}

/** Editors that are sent back through their own link type. Anything else must be a web address. */
const APP_SCHEMES = ["cursor:", "vscode:", "vscode-insiders:", "windsurf:"]
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"]
const MAX_ID_LENGTH = 1500

const isLoopback = (url: URL) => url.protocol === "http:" && LOOPBACK.includes(url.hostname)

export function validRedirectUri(value: string) {
  let url: URL
  try { url = new URL(value) } catch { return false }
  if (url.hash || url.username || url.password || /[\s\\]/.test(value)) return false
  return url.protocol === "https:" || isLoopback(url) || APP_SCHEMES.includes(url.protocol)
}

/** Exact match, except that an app on this computer may pick any port. */
export function redirectAllowed(client: AgentClient, value: string) {
  if (!validRedirectUri(value)) return false
  const wanted = new URL(value)
  return client.redirectUris.some((registered) => {
    if (registered === value) return true
    const known = new URL(registered)
    return isLoopback(known) && isLoopback(wanted) && known.hostname === wanted.hostname &&
      known.pathname === wanted.pathname && known.search === wanted.search
  })
}

/**
 * Where the AI apps people actually use are sent back to. Any other site gets
 * a warning, vscode.dev too: it passes visitors on to an address the app picks.
 */
const KNOWN_HOSTS = ["claude.ai", "claude.com", "chatgpt.com", "chat.openai.com", "cursor.com", "www.cursor.com"]

export type ReturnPlace = { host: string | null; trust: "known" | "computer" | "unknown" }

/** Where approving sends the person. A name is only what an app calls itself, so this is what counts. */
export function returnPlace(redirectUri: string): ReturnPlace {
  const url = new URL(redirectUri)
  if (url.protocol !== "https:") return { host: null, trust: "computer" }
  return { host: url.host, trust: KNOWN_HOSTS.includes(url.host) ? "known" : "unknown" }
}

const cleanName = (value: string) => value.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 60)

const detailsSchema = z.object({
  client_name: z.string().max(200).optional(),
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
})

const PREFIX = "athena_app_"

/** Null when the return addresses can't be used. */
export function registerClient(body: unknown): AgentClient | null {
  const parsed = detailsSchema.safeParse(body)
  if (!parsed.success || !parsed.data.redirect_uris.every(validRedirectUri)) return null
  const name = cleanName(parsed.data.client_name ?? "") || "Unnamed app"
  const redirectUris = parsed.data.redirect_uris
  const payload = Buffer.from(JSON.stringify([name, ...redirectUris])).toString("base64url")
  const id = `${PREFIX}${payload}.${signValue(`agent-client:${payload}`)}`
  return id.length > MAX_ID_LENGTH ? null : { id, name, redirectUris }
}

function readRegistered(id: string): AgentClient | null {
  const [payload, signature, extra] = id.slice(PREFIX.length).split(".")
  if (!payload || !signature || extra !== undefined || !validSignature(`agent-client:${payload}`, signature)) return null
  const [name, ...redirectUris] = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as string[]
  return { id, name, redirectUris }
}

async function readPublished(id: string): Promise<AgentClient | null> {
  const url = new URL(id)
  if (url.href !== id || url.protocol !== "https:" || url.pathname === "/" || url.hash) return null
  const response = await publicFetch(id, {
    headers: { Accept: "application/json" }, redirect: "manual", maxBytes: 20_000, signal: AbortSignal.timeout(6_000),
  })
  if (response.status !== 200) return null
  const body = await response.json() as { client_id?: unknown }
  const parsed = detailsSchema.safeParse(body)
  // The address must name itself, or one site could speak for another.
  if (!parsed.success || body.client_id !== id || !parsed.data.redirect_uris.every((uri) => URL.canParse(uri))) return null
  return { id, name: cleanName(parsed.data.client_name ?? "") || url.host, redirectUris: parsed.data.redirect_uris }
}

/** The app behind an id, or null when it can't be confirmed. */
export async function findClient(id: string): Promise<AgentClient | null> {
  if (!id || id.length > MAX_ID_LENGTH) return null
  try {
    return id.startsWith(PREFIX) ? readRegistered(id) : await readPublished(id)
  } catch {
    return null
  }
}
