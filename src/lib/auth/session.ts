import "@tanstack/react-start/server-only"
import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * A signed cookie naming the signed-in Google account. Signing proves the app
 * issued it; whether that account may still get in is checked against
 * app_users on each request (see proxy.ts), so removing someone takes effect
 * without waiting for their cookie to expire.
 */
export const SESSION_COOKIE = "seo_session"
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60

type Session = { email: string; expiresAt: number }

/**
 * Its own secret, apart from the Google token key, so every session can be
 * cancelled by changing SESSION_SECRET without touching stored Google grants.
 */
function sign(payload: string) {
  const secret = process.env.SESSION_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("SESSION_SECRET must contain at least 32 bytes.")
  return createHmac("sha256", secret).update(payload).digest("base64url")
}

function validSignature(payload: string, signature: string) {
  const expected = Buffer.from(sign(payload))
  const received = Buffer.from(signature)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

export function createSessionValue(email: string) {
  const session: Session = {
    email: email.toLowerCase(),
    expiresAt: Date.now() + SESSION_MAX_AGE * 1000,
  }
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url")
  return `${payload}.${sign(payload)}`
}

export function readSession(value: string | undefined): Session | null {
  if (!value) return null
  if (value.length > 2048) return null
  const parts = value.split(".")
  if (parts.length !== 2) return null
  const [payload, signature] = parts
  if (!payload || !signature) return null
  try {
    if (!validSignature(payload, signature)) return null
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session
    return typeof session.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(session.email) &&
      Number.isFinite(session.expiresAt) && session.expiresAt > Date.now() &&
      session.expiresAt <= Date.now() + SESSION_MAX_AGE * 1000 ? session : null
  } catch {
    return null
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  maxAge: SESSION_MAX_AGE,
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
}
