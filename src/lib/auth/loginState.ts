import { randomBytes } from "node:crypto"
import { signValue, validSignature } from "../google/crypto"
import { safeReturnTo } from "./login"

export function createLoginState(returnTo: string) {
  const nonce = randomBytes(24).toString("base64url")
  const payload = Buffer.from(JSON.stringify({ nonce, returnTo: safeReturnTo(returnTo), createdAt: Date.now() })).toString("base64url")
  return { nonce, state: `${payload}.${signValue(`login:${payload}`)}` }
}

export function readLoginState(value: string, nonce: string | undefined) {
  try {
    if (value.length > 4096 || !nonce) return null
    const parts = value.split(".")
    if (parts.length !== 2) return null
    const [payload, signature] = parts
    if (!payload || !signature || !validSignature(`login:${payload}`, signature)) return null
    const state = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    if (state.nonce !== nonce || !Number.isFinite(state.createdAt) ||
        Date.now() - state.createdAt > 10 * 60 * 1000 || state.createdAt > Date.now()) return null
    return { returnTo: safeReturnTo(state.returnTo) }
  } catch {
    return null
  }
}
