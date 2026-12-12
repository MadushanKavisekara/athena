type CookieOptions = {
  httpOnly?: boolean
  maxAge?: number
  path?: string
  sameSite?: "lax" | "strict" | "none"
  secure?: boolean
}

function serialize(name: string, value: string, options: CookieOptions) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? "/"}`]
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`)
  if (options.httpOnly) parts.push("HttpOnly")
  if (options.secure) parts.push("Secure")
  if (options.sameSite) parts.push(`SameSite=${options.sameSite[0].toUpperCase()}${options.sameSite.slice(1)}`)
  return parts.join("; ")
}

/** A redirect that can also set or clear cookies, for the sign-in routes. */
export function redirectResponse(
  location: string | URL,
  options: { status?: number; set?: Array<[string, string, CookieOptions]>; clear?: string[] } = {},
) {
  const headers = new Headers({ Location: location.toString() })
  for (const [name, value, cookie] of options.set ?? []) {
    headers.append("Set-Cookie", serialize(name, value, cookie))
  }
  for (const name of options.clear ?? []) {
    headers.append("Set-Cookie", serialize(name, "", { path: "/", maxAge: 0 }))
  }
  return new Response(null, { status: options.status ?? 307, headers })
}

/** One cookie from the request. */
export function requestCookie(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=")
    if (index > 0 && part.slice(0, index).trim() === name) {
      try { return decodeURIComponent(part.slice(index + 1).trim()) } catch { return undefined }
    }
  }
  return undefined
}
