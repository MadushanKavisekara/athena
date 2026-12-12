import "@tanstack/react-start/server-only"
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"

const VERSION = "v1"

function encryptionKey() {
  const encoded = process.env.OAUTH_TOKEN_ENCRYPTION_KEY
  if (!encoded) {
    throw new Error("OAUTH_TOKEN_ENCRYPTION_KEY is not configured.")
  }

  const key = Buffer.from(encoded, "base64")
  if (key.length !== 32) {
    throw new Error("OAUTH_TOKEN_ENCRYPTION_KEY must be 32 bytes encoded as base64.")
  }
  return key
}

export function encryptSecret(value: unknown) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return [VERSION, iv, tag, ciphertext]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".")
}

export function decryptSecret<T>(value: string): T {
  const [version, ivValue, tagValue, ciphertextValue] = value.split(".")
  if (
    version !== VERSION ||
    !ivValue ||
    !tagValue ||
    !ciphertextValue
  ) {
    throw new Error("Stored Google credentials have an unknown format.")
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivValue, "base64url"),
  )
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"))
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ])
  return JSON.parse(plaintext.toString("utf8")) as T
}

export function signValue(value: string) {
  return createHmac("sha256", encryptionKey()).update(value).digest("base64url")
}

export function validSignature(value: string, signature: string) {
  const expected = Buffer.from(signValue(value))
  const received = Buffer.from(signature)
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  )
}
