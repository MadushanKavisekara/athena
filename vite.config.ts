import { defineConfig } from "vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import { cloudflare } from "@cloudflare/vite-plugin"
import viteReact from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// Names this build, so the browser never mixes copies from two versions. Vite
// reads this file more than once in a build, and the browser's half must get
// the same name as the server's, so the first reading decides.
process.env.ATHENA_BUILD_ID ??= Date.now().toString(36)

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(process.env.ATHENA_BUILD_ID) },
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  plugins: [
    // ATHENA_STATE_DIR keeps a separate local database (the sample-data demo).
    cloudflare({
      viteEnvironment: { name: "ssr" },
      persistState: process.env.ATHENA_STATE_DIR ? { path: process.env.ATHENA_STATE_DIR } : true,
    }),
    tailwindcss(),
    tanstackStart({
      router: { routesDirectory: "routes", generatedRouteTree: "routeTree.gen.ts" },
    }),
    viteReact(),
  ],
})
