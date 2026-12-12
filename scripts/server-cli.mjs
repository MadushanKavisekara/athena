import { registerHooks } from "node:module"

// Terminal scripts run outside Next's module loader. Keep server-only's
// compile-time barrier in the app, and resolve its empty variant only here.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: new URL("../node_modules/server-only/empty.js", import.meta.url).href, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
