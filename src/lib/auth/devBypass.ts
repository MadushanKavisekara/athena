/**
 * Local development only: skip Google sign-in and act as DEV_AUTH_EMAIL.
 *
 * Three guards, all required: the app is running under `pnpm dev`
 * (production builds never are), DEV_AUTH_EMAIL is set (it lives only in
 * .env.local, never in production), and the page was opened on localhost. The
 * account must still be on the People list, so the bypass can't invent a user.
 */
export function devBypassEmail(host: string | null | undefined) {
  if (process.env.NODE_ENV !== "development") return null
  const email = process.env.DEV_AUTH_EMAIL?.trim().toLowerCase()
  if (!email) return null
  const hostname = host?.replace(/:\d+$/, "")
  if (hostname !== "localhost" && hostname !== "127.0.0.1") return null
  return email
}
