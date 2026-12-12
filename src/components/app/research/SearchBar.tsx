
import { useActionState, useEffect, useState } from "react"
import Link from "@/lib/router/link"
import { useRouter } from "@/lib/router/navigation"
import { RiRefreshLine, RiSearchLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { searchDataForSeo, type SearchState } from "@/actions/dataforseo"
import { LANGUAGES, MARKETS, estimateCost, money, researchInputSchema, type ResearchInput, type ResearchPrices } from "@/lib/dataforseo/types"
import { cx, focusRing } from "@/lib/utils"
import { researchPath } from "@/lib/researchNavigation"
import { PerformanceMenu } from "../PerformanceMenu"
import { quietButton } from "./shared"

const ROWS = [10, 50, 100, 250, 500]

/** Runs a search in one click. The price on the button is the approval. */
function useSearch(input: ResearchInput, prices: ResearchPrices) {
  const router = useRouter()
  const [state, action, pending] = useActionState<SearchState, FormData>(searchDataForSeo, null)
  useEffect(() => {
    if (state?.ok) router.push(`${researchPath(state.kind)}?run=${state.id}`)
  }, [state, router])
  const validated = researchInputSchema.safeParse(input)
  // A raised price applies only to the search it was quoted for.
  const raised = state && !state.ok && "priceMicros" in state && validated.success &&
    JSON.stringify(state.input) === JSON.stringify(validated.data) ? state.priceMicros : null
  const price = raised ?? estimateCost(prices[input.kind], input.kind === "serp" ? 10 : input.limit)
  const error = state && !state.ok ? state.error : null
  return { action, pending, price, error }
}

function Hidden({ input, workspaceId, price }: { input: ResearchInput; workspaceId: string; price: number | null }) {
  return <>
    <input type="hidden" name="workspaceId" value={workspaceId} />
    <input type="hidden" name="kind" value={input.kind} />
    <input type="hidden" name="locationCode" value={input.locationCode} />
    <input type="hidden" name="languageCode" value={input.languageCode} />
    <input type="hidden" name="device" value={input.device} />
    <input type="hidden" name="limit" value={input.limit} />
    {input.mode && <input type="hidden" name="mode" value={input.mode} />}
    <input type="hidden" name="approvedMicros" value={price ?? 0} />
  </>
}

const label = (kind: ResearchInput["kind"]) =>
  kind === "serp" ? "Keyword" : kind === "competitors" || kind === "ai_visibility" ? "Domain" : "Domain or page address"

export function SearchBar({ workspaceId, initial, prices, connected, recent }: {
  workspaceId: string; initial: ResearchInput; prices: ResearchPrices; connected: boolean
  recent: { id: string; label: string; active: boolean }[]
}) {
  const [input, setInput] = useState(initial)
  const set = (patch: Partial<ResearchInput>) => setInput((previous) => ({ ...previous, ...patch }))
  const { action, pending, price, error } = useSearch(input, prices)
  const kind = input.kind
  return <div className="mb-4 space-y-2">
    <form action={action} className="flex flex-wrap items-center gap-2">
      <Hidden input={input} workspaceId={workspaceId} price={price} />
      <label className="flex h-[34px] min-w-0 flex-[1_1_320px] items-center gap-2 rounded-lg border border-(--line-strong) bg-surface px-2.5 shadow-[0_0_0_1px_rgba(0,0,0,0.4),inset_0_1px_0_color-mix(in_srgb,var(--ink)_6%,transparent)] focus-within:border-(--dim)">
        <RiSearchLine className="size-4 shrink-0 text-(--muted-2)" aria-hidden />
        <span className="sr-only">{label(kind)}</span>
        <input name="target" required maxLength={700} value={input.target} onChange={(e) => set({ target: e.target.value })}
          placeholder={kind === "serp" ? "Enter a keyword" : kind === "competitors" || kind === "ai_visibility" ? "Enter a domain, such as example.com" : "Enter a domain or page address"}
          className="h-full w-full min-w-0 !border-0 !bg-transparent text-sm text-(--fg) !shadow-none outline-none placeholder:text-(--dim)" />
      </label>
      {kind === "backlinks" ? <PerformanceMenu label="Show" value={input.mode ?? "one_per_domain"}
        options={[{ value: "one_per_domain", label: "One link per site" }, { value: "as_is", label: "Every link" }]}
        onChange={(value) => set({ mode: value as ResearchInput["mode"] })} /> : <>
        <PerformanceMenu label="Market" value={String(input.locationCode)} options={MARKETS.map((m) => ({ value: String(m.code), label: m.name }))}
          onChange={(value) => set({ locationCode: Number(value) })} />
        <PerformanceMenu label="Language" value={input.languageCode} options={LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
          onChange={(value) => set({ languageCode: value as ResearchInput["languageCode"] })} />
      </>}
      {kind === "serp" ? <PerformanceMenu label="Device" value={input.device} options={[{ value: "desktop", label: "Desktop" }, { value: "mobile", label: "Mobile" }]}
        onChange={(value) => set({ device: value as ResearchInput["device"] })} />
        : <PerformanceMenu label="Rows" value={String(input.limit)} options={ROWS.map((n) => ({ value: String(n), label: String(n) }))}
          onChange={(value) => set({ limit: Number(value) })} />}
      <Button type="submit" disabled={!connected} isLoading={pending} title={connected ? "The most this search can cost. Nothing is charged until you click." : "Connect DataForSEO in Settings, Integrations first."}>
        {price !== null && connected ? `Search · ${money(price)}` : "Search"}
      </Button>
    </form>
    {error && <p role="alert" className="text-sm text-(--bad-text)">{error}</p>}
    {recent.length > 0 && <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-(--dim)">
      Recent
      {recent.map((run) => <Link key={run.id} href={`${researchPath(kind)}?run=${run.id}`} aria-current={run.active ? "page" : undefined}
        className={cx("max-w-60 truncate rounded hover:text-(--fg)", run.active ? "text-(--fg-2)" : "text-(--muted-2)", focusRing)}>{run.label}</Link>)}
    </div>}
  </div>
}

/** Runs the same search again, for a fresh copy of a saved result. */
export function RefreshButton({ workspaceId, input, prices, connected }: { workspaceId: string; input: ResearchInput; prices: ResearchPrices; connected: boolean }) {
  const { action, pending, price, error } = useSearch(input, prices)
  if (!connected) return null
  return <form action={action} className="inline-flex items-center gap-2">
    <Hidden input={input} workspaceId={workspaceId} price={price} />
    <input type="hidden" name="target" value={input.target} />
    <button type="submit" disabled={pending} className={quietButton} title="Collect this search again">
      <RiRefreshLine className={cx("size-3.5", pending && "motion-safe:animate-spin")} aria-hidden />
      {price !== null ? `Refresh · ${money(price)}` : "Refresh"}
    </button>
    {error && <span role="alert" className="max-w-72 text-xs text-(--bad-text)">{error}</span>}
  </form>
}
