type NextRequest = Request
import { requestOrigin } from "@/lib/appOrigin"

export const LOGIN_NONCE_COOKIE = "login_nonce"

/**
 * Where Google sends people back after they pick an account: the address they
 * started from, so the nonce and session cookies stay on one host. Every
 * address the app is served on must be listed as a redirect URI on the Google
 * OAuth client (localhost and the production domain).
 */
export function loginRedirectUri(request: NextRequest) {
  return `${requestOrigin(request)}/api/auth/login/callback`
}

/** Only same-site paths, so the login can't be used to bounce people elsewhere. */
export function safeReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || /[\\\u0000-\u0020\u007f]/.test(value)) return "/"
  try {
    const url = new URL(value, "https://return.invalid")
    return url.origin === "https://return.invalid" ? `${url.pathname}${url.search}${url.hash}` : "/"
  } catch {
    return "/"
  }
}
