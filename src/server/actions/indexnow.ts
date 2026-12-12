import { eq } from "drizzle-orm"
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"
import { revalidatePath } from "@/server/request"
import { db } from "@/db"
import { workspaces } from "@/db/schema"
import { consumeRequestLimit, REQUEST_LIMITS } from "@/lib/requestLimits"
import type { ActionResult } from "./metrics"

/**
 * IndexNow tells Bing, Yandex, Seznam, Naver and Yep about new or changed
 * pages at once, instead of waiting for them to be crawled. It proves you own
 * the site with a key published at https://<domain>/<key>.txt.
 */

const KEY = /^[a-f0-9]{32}$/
const ENDPOINT = "https://api.indexnow.org/indexnow"
const MAX_URLS = 10_000

async function workspaceFor(workspaceId: string) {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1)
  return workspace ?? null
}

/** The site's own hostname, refusing anything that isn't a public name. */
function siteHost(domain: string) {
  const host = domain.trim().toLowerCase()
  const isIp = /^[\d.]+$/.test(host) || host.includes(":")
  if (isIp || !host.includes(".") || /\.(local|localhost|internal)$/.test(host)) return null
  return host
}

/** Makes the site's key (or a new one, which replaces the old file). */
export async function createIndexNowKey(workspaceId: string): Promise<ActionResult> {
  const workspace = await workspaceFor(workspaceId)
  if (!workspace) return { ok: false, error: "Website not found." }
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const key = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")
  await db.update(workspaces).set({ indexNowKey: key }).where(eq(workspaces.id, workspaceId))
  revalidatePath("/settings/integrations")
  return { ok: true, message: "Key created. Add the key file to your site next." }
}

export type KeyCheck = { ok: true; message: string } | { ok: false; error: string }

/** Checks that https://<domain>/<key>.txt is live and holds only the key. */
export async function checkIndexNowKey(workspaceId: string): Promise<KeyCheck> {
  const workspace = await workspaceFor(workspaceId)
  if (!workspace?.indexNowKey) return { ok: false, error: "Create a key first." }
  const host = siteHost(workspace.domain)
  if (!host) return { ok: false, error: "The website's domain isn't a public address." }
  await consumeRequestLimit("provider", workspaceId, REQUEST_LIMITS.provider)
  const url = `https://${host}/${workspace.indexNowKey}.txt`
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) })
    if (response.status >= 300 && response.status < 400) {
      return { ok: false, error: `${url} redirects somewhere else. The file must load at that exact address.` }
    }
    if (!response.ok) return { ok: false, error: `${url} isn't there yet (the site answered ${response.status}).` }
    const body = (await response.text()).trim()
    if (body !== workspace.indexNowKey) {
      return { ok: false, error: "The file is there but should contain only the key, nothing else." }
    }
    return { ok: true, message: "Key file found. You can send pages now." }
  } catch {
    return { ok: false, error: `Couldn't reach ${url}. Check the site is online.` }
  }
}

/**
 * Sends a list of page addresses (one per line) on this website to IndexNow.
 * Addresses on other sites are left out and counted, never sent.
 */
export async function submitIndexNow(workspaceId: string, text: string): Promise<ActionResult> {
  const workspace = await workspaceFor(workspaceId)
  if (!workspace?.indexNowKey || !KEY.test(workspace.indexNowKey)) return { ok: false, error: "Create a key first." }
  const host = siteHost(workspace.domain)
  if (!host) return { ok: false, error: "The website's domain isn't a public address." }

  const lines = text.split(/\s+/).map((line) => line.trim()).filter(Boolean)
  const urls: string[] = []
  let skipped = 0
  for (const line of lines) {
    try {
      const url = new URL(line)
      const sameSite = url.hostname === host || url.hostname === `www.${host}` || `www.${url.hostname}` === host
      if (["http:", "https:"].includes(url.protocol) && sameSite) urls.push(url.href)
      else skipped++
    } catch {
      skipped++
    }
  }
  const unique = [...new Set(urls)].slice(0, MAX_URLS)
  if (unique.length === 0) {
    return { ok: false, error: `Paste full addresses on ${host}, one per line.` }
  }

  await consumeRequestLimit("provider", workspaceId, REQUEST_LIMITS.provider)
  // IndexNow wants one host per request; www and the bare domain are separate.
  const byHost = new Map<string, string[]>()
  for (const url of unique) {
    const h = new URL(url).hostname
    byHost.set(h, [...(byHost.get(h) ?? []), url])
  }
  for (const [h, urlList] of byHost) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: h,
        key: workspace.indexNowKey,
        keyLocation: `https://${h}/${workspace.indexNowKey}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    if (!response) return { ok: false, error: "IndexNow didn't answer. Try again in a minute." }
    if (response.status === 403) return { ok: false, error: `IndexNow couldn't find the key file on ${h}. Use Check key file.` }
    if (response.status === 422) return { ok: false, error: `IndexNow says some addresses don't belong to ${h}.` }
    if (response.status === 429) return { ok: false, error: "IndexNow asked us to slow down. Try again later." }
    if (!response.ok) return { ok: false, error: `IndexNow answered ${response.status}. Try again later.` }
  }

  const sent = `${unique.length} page${unique.length === 1 ? "" : "s"} sent to IndexNow.`
  return { ok: true, message: skipped ? `${sent} ${skipped} skipped (not on ${host}).` : sent }
}
