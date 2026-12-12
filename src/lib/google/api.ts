import "@tanstack/react-start/server-only"
import type { GoogleTokens } from "./types"

/**
 * A small Google client built on fetch, covering just the calls Athena
 * makes: sign-in, Search Console, the Analytics Data and Admin APIs, and the
 * account's email. It replaces the googleapis packages, which are far too
 * large for a Cloudflare Worker. Call sites keep the googleapis shape
 * (`client.searchanalytics.query({ siteUrl, requestBody })` returning
 * `{ data }`), and the OAuth client refreshes its access token the same way.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token"
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"

/** Raised for any failed Google call. `code` is the HTTP status, as gaxios had it. */
export class GoogleApiError extends Error {
  code?: number
  status?: number
  response?: { status: number; data: unknown }

  constructor(message: string, status?: number, data?: unknown) {
    super(message)
    this.name = "GoogleApiError"
    this.code = status
    this.status = status
    if (status !== undefined) this.response = { status, data }
  }
}

type RequestOptions = { timeout?: number; retry?: boolean }

async function readError(response: Response) {
  const data = await response.json().catch(() => null) as
    | { error?: string | { message?: string; status?: string }; error_description?: string }
    | null
  const error = data?.error
  const message = typeof error === "string"
    ? error
    : error?.message ?? `Google returned ${response.status}.`
  return new GoogleApiError(message, response.status, data)
}

class OAuth2 {
  credentials: GoogleTokens = {}
  private refreshing: Promise<void> | null = null

  constructor(
    private clientId?: string,
    private clientSecret?: string,
    private redirectUri?: string,
  ) {}

  setCredentials(tokens: GoogleTokens) {
    this.credentials = { ...tokens }
  }

  generateAuthUrl(options: {
    scope: readonly string[] | string[]
    state?: string
    prompt?: string
    access_type?: "online" | "offline"
    include_granted_scopes?: boolean
  }) {
    const url = new URL(AUTH_URL)
    url.searchParams.set("client_id", this.clientId ?? "")
    if (this.redirectUri) url.searchParams.set("redirect_uri", this.redirectUri)
    url.searchParams.set("response_type", "code")
    url.searchParams.set("scope", options.scope.join(" "))
    if (options.state) url.searchParams.set("state", options.state)
    if (options.prompt) url.searchParams.set("prompt", options.prompt)
    if (options.access_type) url.searchParams.set("access_type", options.access_type)
    if (options.include_granted_scopes) url.searchParams.set("include_granted_scopes", "true")
    return url.toString()
  }

  private async tokenRequest(body: Record<string, string>) {
    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: this.clientId ?? "", client_secret: this.clientSecret ?? "", ...body }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw await readError(response)
    const data = await response.json() as {
      access_token?: string; refresh_token?: string; expires_in?: number
      scope?: string; token_type?: string; id_token?: string
    }
    const tokens: GoogleTokens = {
      access_token: data.access_token ?? null,
      scope: data.scope,
      token_type: data.token_type ?? null,
      expiry_date: data.expires_in ? Date.now() + data.expires_in * 1000 : null,
      id_token: data.id_token ?? null,
    }
    if (data.refresh_token) tokens.refresh_token = data.refresh_token
    return tokens
  }

  /** Swaps the code Google sent back for tokens. */
  async getToken(code: string) {
    const tokens = await this.tokenRequest({
      code,
      grant_type: "authorization_code",
      redirect_uri: this.redirectUri ?? "",
    })
    return { tokens }
  }

  private async refresh() {
    const refreshToken = this.credentials.refresh_token
    if (!refreshToken) throw new GoogleApiError("No refresh token is set.")
    const tokens = await this.tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken })
    this.credentials = { ...this.credentials, ...tokens, refresh_token: tokens.refresh_token ?? refreshToken }
  }

  /** A current access token, refreshed when it has expired (or nearly). */
  async accessToken(force = false) {
    const { access_token: token, expiry_date: expires } = this.credentials
    if (force || !token || (expires != null && expires < Date.now() + 60_000)) {
      this.refreshing ??= this.refresh().finally(() => { this.refreshing = null })
      await this.refreshing
    }
    return this.credentials.access_token ?? ""
  }

  /** Checks a sign-in ID token's signature, audience, issuer and expiry. */
  async verifyIdToken({ idToken, audience }: { idToken: string; audience?: string }) {
    const [headerPart, payloadPart, signaturePart] = idToken.split(".")
    if (!headerPart || !payloadPart || !signaturePart) throw new GoogleApiError("The ID token is malformed.")
    const decode = (part: string) => JSON.parse(new TextDecoder().decode(base64UrlBytes(part)))
    const header = decode(headerPart) as { kid?: string; alg?: string }
    const payload = decode(payloadPart) as Record<string, unknown>
    if (header.alg !== "RS256" || !header.kid) throw new GoogleApiError("The ID token uses an unexpected signature.")

    const certs = await fetch(CERTS_URL, { signal: AbortSignal.timeout(10_000) })
    if (!certs.ok) throw await readError(certs)
    const { keys } = await certs.json() as { keys: Array<JsonWebKey & { kid?: string }> }
    const jwk = keys.find((key) => key.kid === header.kid)
    if (!jwk) throw new GoogleApiError("The ID token's signing key is unknown.")
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"])
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      base64UrlBytes(signaturePart),
      new TextEncoder().encode(`${headerPart}.${payloadPart}`),
    )
    if (!valid) throw new GoogleApiError("The ID token's signature is invalid.")
    if (payload.iss !== "accounts.google.com" && payload.iss !== "https://accounts.google.com") {
      throw new GoogleApiError("The ID token has the wrong issuer.")
    }
    if (audience && payload.aud !== audience) throw new GoogleApiError("The ID token has the wrong audience.")
    if (typeof payload.exp !== "number" || payload.exp * 1000 < Date.now() - 5 * 60_000) {
      throw new GoogleApiError("The ID token has expired.")
    }
    return { getPayload: () => payload }
  }

  /** A JSON request to a Google API, retried once with a fresh token on 401. */
  async request<T>(url: string, init: { method?: string; body?: unknown } = {}, options: RequestOptions = {}): Promise<{ data: T }> {
    const attempts = options.retry === false ? 1 : 3
    let forceRefresh = false
    for (let attempt = 1; ; attempt++) {
      const token = await this.accessToken(forceRefresh)
      const response = await fetch(url, {
        method: init.method ?? "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(options.timeout ?? 60_000),
      })
      if (response.ok) return { data: await response.json() as T }
      if (response.status === 401 && !forceRefresh && this.credentials.refresh_token) {
        forceRefresh = true
        continue
      }
      const retryable = response.status === 429 || response.status >= 500
      if (!retryable || attempt >= attempts) throw await readError(response)
      await response.body?.cancel()
      forceRefresh = false
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt))
    }
  }
}

function base64UrlBytes(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=")
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export const auth = { OAuth2 }
export type OAuth2Client = OAuth2

type Client = { auth: OAuth2; version?: string }
const enc = encodeURIComponent

export type SearchAnalyticsRow = {
  keys?: string[] | null
  clicks?: number | null
  impressions?: number | null
  ctr?: number | null
  position?: number | null
}

export function searchconsole({ auth: client }: Client) {
  const base = "https://searchconsole.googleapis.com/webmasters/v3"
  return {
    searchanalytics: {
      query: (params: { siteUrl: string; requestBody: object }, options?: RequestOptions) =>
        client.request<{
          rows?: SearchAnalyticsRow[] | null
          metadata?: { firstIncompleteDate?: string | null; firstIncompleteHour?: string | null } | null
        }>(`${base}/sites/${enc(params.siteUrl)}/searchAnalytics/query`, { method: "POST", body: params.requestBody }, options),
    },
    sites: {
      list: () =>
        client.request<{ siteEntry?: Array<{ siteUrl?: string | null; permissionLevel?: string | null }> | null }>(`${base}/sites`),
    },
    sitemaps: {
      list: (params: { siteUrl: string }) =>
        client.request<{
          sitemap?: Array<{
            path?: string | null
            lastSubmitted?: string | null
            lastDownloaded?: string | null
            isPending?: boolean | null
            errors?: string | number | null
            warnings?: string | number | null
            contents?: Array<{ type?: string | null; submitted?: string | number | null; indexed?: string | number | null }> | null
          }> | null
        }>(`${base}/sites/${enc(params.siteUrl)}/sitemaps`),
    },
    urlInspection: {
      index: {
        inspect: (params: { requestBody: { inspectionUrl: string; siteUrl: string; languageCode?: string } }) =>
          client.request<{ inspectionResult?: Record<string, unknown> | null }>(
            "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
            { method: "POST", body: params.requestBody },
          ),
      },
    },
  }
}

export function analyticsdata({ auth: client }: Client) {
  return {
    properties: {
      runReport: (params: { property: string; requestBody: object }) =>
        client.request<{
          rows?: Array<{
            dimensionValues?: Array<{ value?: string | null }> | null
            metricValues?: Array<{ value?: string | null }> | null
          }> | null
          rowCount?: number | null
          propertyQuota?: Record<string, unknown> | null
        }>(`https://analyticsdata.googleapis.com/v1beta/${params.property}:runReport`, { method: "POST", body: params.requestBody }),
    },
  }
}

export function analyticsadmin({ auth: client }: Client) {
  return {
    accountSummaries: {
      list: (params: { pageSize?: number; pageToken?: string } = {}) => {
        const url = new URL("https://analyticsadmin.googleapis.com/v1beta/accountSummaries")
        if (params.pageSize) url.searchParams.set("pageSize", String(params.pageSize))
        if (params.pageToken) url.searchParams.set("pageToken", params.pageToken)
        return client.request<{
          accountSummaries?: Array<{
            displayName?: string | null
            propertySummaries?: Array<{ property?: string | null; displayName?: string | null }> | null
          }> | null
          nextPageToken?: string | null
        }>(url.toString())
      },
    },
  }
}

export function oauth2({ auth: client }: Client) {
  return {
    userinfo: {
      get: () =>
        client.request<{ email?: string | null; verified_email?: boolean | null; name?: string | null; picture?: string | null }>(
          "https://www.googleapis.com/oauth2/v2/userinfo",
        ),
    },
  }
}
