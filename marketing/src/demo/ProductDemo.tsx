// The product window on the home page: the app's own frame and pages,
// running in the browser on Brightpath's sample data. Nothing here is drawn
// for the website, so when a page changes in the app, re-running
// scripts/export-site-sample.mjs and rebuilding brings the change here too.
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  type AnyRoute,
} from "@tanstack/react-router"
import Link from "@/lib/router/link"
import { AppFrame } from "@/components/app/AppFrame"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { OverviewPage } from "@/components/app/pages/OverviewPage"
import { OrganicPage } from "@/components/app/pages/OrganicPage"
import { AiSearchPage } from "@/components/app/pages/AiSearchPage"
import { ContentPage } from "@/components/app/pages/ContentPage"
import { KeywordTargetsPage } from "@/components/app/pages/KeywordTargetsPage"
import { KeywordRankingsPage } from "@/components/app/pages/KeywordRankingsPage"
import { AuditsPage } from "@/components/app/pages/AuditsPage"
import { IndexingPage } from "@/components/app/pages/IndexingPage"
import { hasSample, loadSample, shell } from "./sample"
import { DEMO_ACTION_EVENT } from "./rpc"

type View = ComponentType<{ data: never }>

/** The pages in the window, with the loading state each shows in the app. */
const PAGES: { path: string; view: View; pending: () => ReactNode }[] = [
  { path: "/", view: OverviewPage as View, pending: () => <PageSkeleton title="Overview" filters sections={["cards", "kpis", "chart-side"]} /> },
  { path: "/organic", view: OrganicPage as View, pending: () => <PageSkeleton title="Organic Search" filters sections={["chart", "table"]} /> },
  { path: "/ai-search", view: AiSearchPage as View, pending: () => <PageSkeleton title="AI Search" filters sections={["kpis", "chart-side"]} /> },
  { path: "/content", view: ContentPage as View, pending: () => <PageSkeleton title="Content" sections={["kpis", "board"]} /> },
  { path: "/audits", view: AuditsPage as View, pending: () => <PageSkeleton title="Audits" sections={["cards", "table"]} /> },
  { path: "/indexing", view: IndexingPage as View, pending: () => <PageSkeleton title="Indexing" sections={["kpis", "table"]} /> },
  { path: "/keywords", view: KeywordTargetsPage as View, pending: () => <PageSkeleton title="Keywords" sections={["tabs", "kpis", "table"]} /> },
  { path: "/keywords/rankings", view: KeywordRankingsPage as View, pending: () => <PageSkeleton title="Keywords" filters sections={["tabs", "table"]} /> },
]

/** Which saved page answers an address: the chosen date range where we have it. */
function sampleFor(path: string, search: { range?: unknown; compare?: unknown }) {
  if (path === "/" && search.compare === "year") return "/?compare=year"
  const range = typeof search.range === "string" ? search.range : ""
  if (range && range !== "28d") {
    const href = `${path}?range=${range}`
    if (hasSample(href)) return href
  }
  return path
}

let signInUrl = "/"

function Frame() {
  const paths = new Set(PAGES.map((p) => p.path))
  // Only the pages the window can show, so every link in the sidebar works.
  const groups = shell.groups
    .map((group) => ({ ...group, items: group.items.filter((item) => paths.has(item.href)) }))
    .filter((group) => group.items.length > 0)
  return (
    <AppFrame {...shell} groups={groups}>
      <Outlet />
    </AppFrame>
  )
}

function NotInDemo() {
  return (
    <div className="grid min-h-[60%] place-items-center px-4 py-16 text-center">
      <div className="max-w-sm">
        <p className="text-base font-medium text-(--fg)">This part lives in the full app</p>
        <p className="mt-2 text-sm leading-5 text-(--fg-3)">
          You&apos;re looking at Brightpath, a sample website. Sign in to set up your own site and open everything.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <a href={signInUrl} className="site-btn site-btn-primary h-9 px-3.5 text-sm">Get started free</a>
          <Link href="/" className="site-btn site-btn-secondary h-9 px-3.5 text-sm">Back to Overview</Link>
        </div>
      </div>
    </div>
  )
}

const rootRoute = createRootRoute({ component: Frame, notFoundComponent: NotInDemo })

const pageRoutes: AnyRoute[] = PAGES.map(({ path, view: View, pending }) => {
  const route: AnyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path,
    validateSearch: (search: Record<string, unknown>) => search,
    loaderDeps: ({ search }: { search: Record<string, unknown> }) => ({ range: search.range, compare: search.compare }),
    loader: ({ deps }: { deps: { range?: unknown; compare?: unknown } }) => loadSample(sampleFor(path, deps)),
    pendingComponent: pending,
    component: function DemoPage() {
      return <View data={route.useLoaderData() as never} />
    },
  })
  return route
})

const router = createRouter({
  routeTree: rootRoute.addChildren(pageRoutes),
  history: createMemoryHistory({ initialEntries: ["/"] }),
  // Sample data never changes: once a page is loaded it stays loaded.
  defaultStaleTime: Infinity,
  defaultPreloadStaleTime: Infinity,
  defaultPendingMs: 150,
  // Never move the website itself: only the window's page goes back to the top.
  scrollRestoration: () => false,
})
// The page arrives already drawn: tell the router, so it picks up that
// drawing instead of starting again (as it does in the app).
if (typeof document !== "undefined") Object.assign(router, { ssr: { manifest: undefined } })
// The first page is ready before anything is drawn, on the server and in the browser.
await router.load()

const NOTE = "This is Brightpath, a sample website, so nothing is saved."

export default function ProductDemo({ getStartedUrl }: { getStartedUrl: string }) {
  signInUrl = getStartedUrl
  const root = useRef<HTMLDivElement>(null)
  const [note, setNote] = useState<{ text: string; key: number } | null>(null)

  useEffect(() => {
    const show = (text = NOTE) => setNote({ text, key: Date.now() })
    const onAction = () => show()
    // Plain links and forms would leave the page: the router's own links
    // have already been handled by the time a click gets here.
    const inDemo = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(root.current?.contains(target) || target.closest("[data-radix-popper-content-wrapper], [role='dialog']"))
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || !inDemo(event.target)) return
      const link = (event.target as Element).closest("a[href]")
      if (!link || link.closest("[data-demo-allow]")) return
      event.preventDefault()
      show("Links out of the sample website are off in this preview.")
    }
    const onSubmit = (event: SubmitEvent) => {
      if (!inDemo(event.target)) return
      event.preventDefault()
      show()
    }
    window.addEventListener(DEMO_ACTION_EVENT, onAction)
    document.addEventListener("click", onClick)
    document.addEventListener("submit", onSubmit)
    return () => {
      window.removeEventListener(DEMO_ACTION_EVENT, onAction)
      document.removeEventListener("click", onClick)
      document.removeEventListener("submit", onSubmit)
    }
  }, [])

  // The hero app is always dark, even on the light site. Menus, lists and
  // dialogs it opens are drawn at the end of the page rather than inside
  // it, so they get the dark theme here when they appear after a press or
  // key inside the app (or inside one of its own open menus).
  useEffect(() => {
    let fromDemo = false
    const note = (event: Event) => {
      const target = event.target
      fromDemo =
        target instanceof Element &&
        Boolean(root.current?.contains(target) || target.closest("[data-demo-layer]"))
    }
    const observer = new MutationObserver((records) => {
      if (!fromDemo) return
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement) || node.tagName === "SCRIPT") continue
          node.classList.add("dark")
          node.dataset.demoLayer = ""
          node.style.color = "var(--fg)"
        }
      }
    })
    observer.observe(document.body, { childList: true })
    window.addEventListener("pointerdown", note, true)
    window.addEventListener("keydown", note, true)
    return () => {
      observer.disconnect()
      window.removeEventListener("pointerdown", note, true)
      window.removeEventListener("keydown", note, true)
    }
  }, [])

  useEffect(
    () =>
      router.subscribe("onResolved", ({ pathChanged }) => {
        if (pathChanged) root.current?.querySelector("main")?.scrollTo({ top: 0 })
      }),
    [],
  )

  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(null), 4200)
    return () => clearTimeout(timer)
  }, [note])

  return (
    <div ref={root} className="demo-root relative h-full">
      <RouterProvider router={router} />
      {note && (
        <div key={note.key} role="status" className="demo-note">
          <span>{note.text}</span>
          <a href={getStartedUrl} data-demo-allow className="font-medium text-(--accent) hover:underline">
            Use it on your site
          </a>
        </div>
      )}
    </div>
  )
}
