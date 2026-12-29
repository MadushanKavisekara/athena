import { createServerFn } from "@tanstack/react-start"
import { isRedirect } from "@tanstack/react-router"
import { activeRouter } from "@/lib/router/active"
import { dropCopies, keepCurrentPage } from "@/lib/pageCopies"
import { encodeCall } from "./encode"

/**
 * The one server function every save goes through. It looks the action up by
 * name in src/server/actions/registry.ts and runs it there.
 */
// Not strict: an action's result is whatever it returns (plain data, Dates).
const runAction = createServerFn({ method: "POST", strict: false })
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) throw new Error("Unknown action.")
    return data
  })
  .handler(async ({ data }) => {
    const { dispatchAction } = await import("@/server/actions/dispatch")
    return dispatchAction(data)
  })

/** When the page last reloaded its data after a save. */
let reloadedAt = 0

/** True just after a save already brought in fresh data, so asking again would only repeat it. */
export const justReloaded = () => Date.now() - reloadedAt < 500

const listeners = new Set<() => void>()

/** Calls back after each save that changed something. Returns a function that stops it. */
export function onSaved(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Runs a server action without reloading the page's data afterwards. */
export async function runQuietly(name: string, args: unknown[]) {
  return runAction({ data: encodeCall(name, args) }) as Promise<{ value: unknown; changed: boolean }>
}

async function follow(error: unknown) {
  const router = activeRouter()
  if (isRedirect(error) && router) {
    // An action that sends you on has nearly always saved something first.
    await dropCopies()
    await router.navigate(error.options)
    return true
  }
  return false
}

/**
 * Wraps a server action so buttons and forms call it like a normal function.
 * When the action saved something, the current page reloads its data, so the
 * change shows at once. A redirect from the action moves to that page.
 */
export function serverAction<F extends (...args: never[]) => Promise<unknown>>(name: string): F {
  const call = async (...args: unknown[]) => {
    try {
      const result = await runQuietly(name, args)
      // sync: wait for the fresh data before showing it. Without it the page
      // keeps the data from before the save until the next reload.
      if (result.changed) {
        await dropCopies()
        await activeRouter()?.invalidate({ sync: true })
        reloadedAt = Date.now()
        keepCurrentPage()
        for (const listener of listeners) listener()
      }
      return result.value
    } catch (error) {
      if (await follow(error)) return undefined
      throw error
    }
  }
  return call as unknown as F
}
