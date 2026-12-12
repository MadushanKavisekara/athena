// The set-up section: the three steps on the left, and on the right one
// window where the app's own sign-in card, its "pick your site" panel and
// the real Clicks card are layered. The current step's piece comes to the
// front and the cursor moves to it; it moves on by itself until a step is
// picked.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { RiLineChartLine } from "@remixicon/react"
import { SignInCard } from "@/components/app/SignInCard"
import { GettingStarted } from "@/components/app/GettingStarted"
import { KpiCard } from "@/components/app/KpiCard"
import { formatters } from "@/lib/format"
import type { OverviewPageData } from "@/routes/_main/index"
import { brands } from "../brands"
import { loadSample } from "./sample"
import { FigmaCursor, Reveal } from "./Reveal"

const overview = (await loadSample<OverviewPageData>("/")) as NonNullable<OverviewPageData>

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

function SearchConsoleIcon() {
  const brand = brands.searchConsole
  return (
    <svg
      viewBox={brand.viewBox}
      className="size-[18px]"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: brand.body.replaceAll("$", "setup-gsc-") }}
    />
  )
}

type Step = {
  title: string
  text: string
  icon: () => ReactNode
  piece: () => ReactNode
  /** Where the piece sits in the window, and its width. */
  at: { left: string; top: string; width: number }
  /** Where the cursor goes when this step is current. */
  cursor: { left: string; top: string }
}

const STEPS: Step[] = [
  {
    title: "Sign in with Google",
    text: "Your Google account is your Athena account. No card, no trial clock.",
    icon: GoogleIcon,
    piece: () => <SignInCard signupOpen href="#" />,
    at: { left: "5%", top: "7%", width: 330 },
    cursor: { left: "30%", top: "37%" },
  },
  {
    title: "Pick your site",
    text: "Choose your Search Console property. Analytics and Bing are one click each.",
    icon: SearchConsoleIcon,
    piece: () => <GettingStarted state="pick-property" workspaceId={overview.workspaceId} />,
    at: { left: "34%", top: "28%", width: 390 },
    cursor: { left: "46%", top: "66%" },
  },
  {
    title: "Read it each morning",
    text: "Up to 16 months of history on day one, then fresh numbers every day.",
    icon: () => <RiLineChartLine className="size-[18px] text-(--accent)" aria-hidden />,
    piece: () => (
      <KpiCard
        {...overview.kpis.clicks}
        href={undefined}
        comparedWith="the previous 28 days"
        value={formatters.number(overview.totals.clicks)}
      />
    ),
    at: { left: "8%", top: "55%", width: 300 },
    cursor: { left: "38%", top: "80%" },
  },
]

const STEP_MS = 4500

function SetupSteps() {
  const [active, setActive] = useState(0)
  const [auto, setAuto] = useState(true)
  const [visible, setVisible] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = root.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.4 })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const playing = auto && visible
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => setActive((i) => (i + 1) % STEPS.length), STEP_MS)
    return () => clearTimeout(timer)
  }, [playing, active])

  const pick = (i: number) => {
    setAuto(false)
    setActive(i)
  }

  return (
    <div ref={root} className="grid items-center gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-12">
      <ol className="space-y-1.5">
        {STEPS.map((step, i) => {
          const on = i === active
          return (
            <li key={step.title}>
              <Reveal delay={0.05 + i * 0.06}>
                <button
                  type="button"
                  onClick={() => pick(i)}
                  aria-pressed={on}
                  className={`relative flex w-full gap-4 overflow-hidden rounded-xl p-4 text-left transition-colors duration-200 ${on ? "selected" : "hover:bg-(--ink)/[0.03]"}`}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-(--panel) shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]">
                    {step.icon()}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-baseline gap-2">
                      <span className="text-[13px] font-medium tabular-nums text-(--muted)">0{i + 1}</span>
                      <span className={`text-[16px] font-medium tracking-[-0.01em] ${on ? "text-(--fg)" : "text-(--fg-2)"}`}>{step.title}</span>
                    </span>
                    <span className="mt-1 block text-[14.5px] leading-[1.55] text-(--fg-3)">{step.text}</span>
                  </span>
                </button>
              </Reveal>
            </li>
          )
        })}
      </ol>

      <Reveal anim="pop" className="setup-stage">
        {STEPS.map((step, i) => {
          const on = i === active
          return (
            <div
              key={step.title}
              className="setup-layer"
              data-on={on ? "" : undefined}
              style={
                {
                  "--left": step.at.left,
                  "--top": step.at.top,
                  "--w": `${step.at.width}px`,
                  zIndex: on ? 10 : i + 1,
                } as CSSProperties
              }
              aria-hidden={on ? undefined : true}
            >
              {step.piece()}
            </div>
          )
        })}
        <div
          className="setup-cursor pointer-events-none absolute z-20 hidden md:block"
          style={{ left: STEPS[active].cursor.left, top: STEPS[active].cursor.top }}
        >
          <Reveal anim="cursor" delay={0.5}>
            <FigmaCursor />
          </Reveal>
        </div>
      </Reveal>
    </div>
  )
}

const router = createRouter({
  routeTree: createRootRoute({ component: SetupSteps }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
  scrollRestoration: () => false,
})
await router.load()
if (typeof document !== "undefined") Object.assign(router, { ssr: { manifest: undefined } })

export default function Setup() {
  return (
    <div className="demo-root">
      <RouterProvider router={router} />
    </div>
  )
}
