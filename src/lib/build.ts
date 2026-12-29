declare const __BUILD_ID__: string | undefined

/** Names this build of the app (set in vite.config.ts). "dev" outside a build. */
export const BUILD = typeof __BUILD_ID__ === "undefined" ? "dev" : __BUILD_ID__
