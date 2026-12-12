/** Use an operator-configured address for redirects and requests carrying cookies. */
export function appOrigin() {
  const configured = process.env.APP_URL
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error("Set APP_URL to this installation's public address.")
  }
  const url = new URL(configured || "http://localhost:3000")
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]"
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && local))) {
    throw new Error("APP_URL must be an HTTPS origin, or an HTTP localhost origin.")
  }
  return url.origin
}

export function requestOrigin(request: { url: string }) {
  const origin = appOrigin()
  if (new URL(request.url).origin !== origin) throw new Error("Use this installation's configured address.")
  return origin
}

/** Browser POST endpoints need an explicit same-origin check. */
export function isSameOrigin(request: Request) {
  try {
    return request.headers.get("origin") === requestOrigin(request)
  } catch {
    return false
  }
}
