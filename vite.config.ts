import { defineConfig } from "vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import { cloudflare } from "@cloudflare/vite-plugin"
import viteReact from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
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
