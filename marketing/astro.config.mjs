// @ts-check
import { fileURLToPath } from "node:url"
import { defineConfig } from "astro/config"
import react from "@astrojs/react"
import sitemap from "@astrojs/sitemap"
import tailwindcss from "@tailwindcss/vite"
for (const path of [".env", ".env.local"]) {
  try { process.loadEnvFile(path) } catch {}
}
const siteUrl = process.env.PUBLIC_SITE_URL || "https://athenaco.site"

/** The app's own code, which the product window on the home page reuses. */
const appSrc = fileURLToPath(new URL("../src/", import.meta.url))
const here = (path) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  site: siteUrl || undefined,
  integrations: [react(), ...(siteUrl ? [sitemap()] : [])],
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: [
        // Saves go nowhere on the website: the demo shows a note instead.
        { find: /^@\/lib\/rpc\/client$/, replacement: here("./src/demo/rpc.ts") },
        // Anything that reaches for the server stops the build here, loudly.
        { find: /^@tanstack\/react-start(\/server-only)?$/, replacement: here("./src/demo/no-server.ts") },
        { find: /^server-only$/, replacement: here("./src/demo/no-server.ts") },
        { find: /^@\//, replacement: appSrc },
      ],
      // One copy of React and the router for the app's pieces and the site.
      dedupe: ["react", "react-dom", "@tanstack/react-router"],
    },
    server: { fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] } },
    // The app's pieces live outside this folder, so the development server
    // doesn't find their packages on its own. Name the older-style ones.
    optimizeDeps: {
      include: [
        "react",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "react-dom",
        "react-dom/client",
        "@tanstack/react-router",
        "recharts",
        "@dnd-kit/core",
        "@dnd-kit/sortable",
        "@dnd-kit/utilities",
        "@remixicon/react",
        "clsx",
        "tailwind-merge",
        "tailwind-variants",
        "date-fns",
        "papaparse",
        "i18n-iso-countries/index",
      ],
    },
  },
})
