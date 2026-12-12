import "@tanstack/react-start/server-only"
import { isNotFound, isRedirect } from "@tanstack/react-router"
import { decodeCall } from "@/lib/rpc/encode"
import { requestState } from "@/server/context"
import { actionModules } from "./registry"

/**
 * Runs one save on the server. Only functions exported from the files in this
 * folder can be called, and each one checks sign-in and workspace access
 * itself. Unexpected errors reach the browser as a plain message, never the
 * underlying provider or database text.
 */
export async function dispatchAction(body: FormData) {
  const { name, args } = decodeCall(body)
  const [moduleName, exportName] = name.split(".")
  const module = Object.hasOwn(actionModules, moduleName) ? actionModules[moduleName] : undefined
  const action = module && Object.hasOwn(module, exportName) ? module[exportName] : undefined
  if (typeof action !== "function") throw new Error("Unknown action.")

  try {
    const value = await (action as (...input: unknown[]) => Promise<unknown>)(...args)
    return { value, changed: requestState()?.changed ?? false }
  } catch (error) {
    if (isRedirect(error) || isNotFound(error)) throw error
    console.error(`The ${name} action failed.`, error instanceof Error ? error.message : "")
    throw new Error("Something went wrong. Please try again.")
  }
}
