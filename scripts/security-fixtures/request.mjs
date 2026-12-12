// Loaded only by test-security through Node's module hooks, in place of
// src/server/request.ts (which needs a live TanStack Start request).
export async function headers() { return new Headers({ host: "localhost:3000" }) }
export async function cookies() {
  return {
    get: (key) => {
      const value = globalThis.__athenaSecurityCookies.get(key)
      return value === undefined ? undefined : { name: key, value }
    },
    set: (key, value) => globalThis.__athenaSecurityCookies.set(key, value),
    delete: (key) => globalThis.__athenaSecurityCookies.delete(key),
  }
}
export function revalidatePath() {}
export function refresh() {}
export function redirect(href) { throw Object.assign(new Error(`Redirect to ${href}`), { href }) }
export function notFound() { throw new Error("Not found") }
export function after(task) { void Promise.resolve().then(task) }
