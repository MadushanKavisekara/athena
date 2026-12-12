import { createServerFn } from "@tanstack/react-start"
import { isRedirect } from "@tanstack/react-router"
import { activeRouter } from "@/lib/router/active"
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

async function follow(error: unknown) {
  const router = activeRouter()
  if (isRedirect(error) && router) {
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
      const result = await runAction({ data: encodeCall(name, args) }) as { value: unknown; changed: boolean }
      // sync: wait for the fresh data before showing it. Without it the page
      // keeps the data from before the save until the next reload.
      if (result.changed) await activeRouter()?.invalidate({ sync: true })
      return result.value
    } catch (error) {
      if (await follow(error)) return undefined
      throw error
    }
  }
  return call as unknown as F
}
