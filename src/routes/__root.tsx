import type { ReactNode } from "react"
import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router"
import { createIsomorphicFn } from "@tanstack/react-start"
import { getCookie } from "@tanstack/react-start/server"
import { siteConfig } from "@/app/siteConfig"
import { currentTheme, parseTheme, THEME_COOKIE, THEME_SCRIPT } from "@/lib/theme"
import { ThemeWatcher } from "@/components/app/ThemeSwitcher"
import styles from "@/styles.css?url"

/** The saved theme: from the request's cookie on the server, the page's on the client. */
const savedTheme = createIsomorphicFn()
  .server(() => parseTheme(getCookie(THEME_COOKIE)))
  .client(() => currentTheme())

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: siteConfig.name },
      { name: "description", content: siteConfig.description },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "apple-touch-icon", href: "/apple-icon.png" },
    ],
    // Settles "System" to light or dark before anything paints.
    scripts: [{ children: THEME_SCRIPT }],
  }),
  component: RootComponent,
})

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children }: { children: ReactNode }) {
  // "System" can only be settled in the browser, so the server paints dark
  // and the head script corrects it before the first frame.
  const light = savedTheme() === "light"
  return (
    <html
      lang="en"
      className={`${light ? "light" : "dark"} h-full antialiased`}
      style={{ colorScheme: light ? "light" : "dark" }}
      // The head script may switch the class before React takes over.
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        <ThemeWatcher />
        <Scripts />
      </body>
    </html>
  )
}
