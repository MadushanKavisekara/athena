import type { AccessLevel } from "@/lib/access"
import { cx } from "@/lib/utils"
import { Choices } from "./Choices"
import { Toggle } from "./Toggle"

export type AgentSite = { id: string; name: string; domain: string }
export type AgentLimits = { level: AccessLevel; every: boolean; sites: string[] }

export const limitsInput = (limits: AgentLimits) => ({ level: limits.level, workspaceIds: limits.every ? null : limits.sites })

/** What an AI agent can do and which websites it sees. Used when approving one and when changing it later. */
export function AgentAccess({ limits, sites, onChange }: { limits: AgentLimits; sites: AgentSite[]; onChange: (limits: AgentLimits) => void }) {
  return (
    <>
      <div>
        <Choices
          label="What it can do"
          name="agent-level"
          value={limits.level}
          onChange={(level) => onChange({ ...limits, level })}
          options={[
            { value: "view", title: "Can view", hint: "Read your numbers, keywords, blogs and audits." },
            { value: "edit", title: "Can edit", hint: "Also add keywords, blog ideas and chart notes." },
          ]}
        />
        {limits.level === "edit" && <p className="mt-2 text-[12.5px] leading-[17px] text-(--muted)">It can&apos;t delete anything or spend your DataForSEO balance.</p>}
      </div>
      <div>
        <Choices
          label="Websites it can see"
          name="agent-sites"
          value={limits.every ? "every" : "some"}
          onChange={(value) => onChange({ ...limits, every: value === "every" })}
          options={[
            { value: "every", title: "Every website", hint: "Including ones added later." },
            { value: "some", title: "Only some", hint: "You choose which." },
          ]}
        />
        {!limits.every && (
          <div className="mt-2">
            {sites.map((site) => {
              const on = limits.sites.includes(site.id)
              const toggle = () => onChange({ ...limits, sites: on ? limits.sites.filter((id) => id !== site.id) : [...limits.sites, site.id] })
              return (
                <div key={site.id} className="flex min-h-9 items-center gap-[9px]">
                  {/* The name works as part of the switch; the switch itself is what keyboards reach. */}
                  <span onClick={toggle} className={cx("min-w-0 flex-1 cursor-pointer truncate text-sm leading-[18px]", on ? "text-(--fg-2)" : "text-(--muted)")}>
                    {site.name} <span className="text-xs text-(--muted)">{site.domain}</span>
                  </span>
                  <Toggle label={site.name} on={on} onChange={toggle} />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}

const PATHS: [RegExp, React.ReactNode][] = [
  [/code|codex|cli\b/i, <path key="p" d="m3 5 3 3-3 3M8 11.5h5" />],
  [/^claude/i, <path key="p" d="M8 2.5v11M2.5 8h11M4.1 4.1l7.8 7.8M11.9 4.1l-7.8 7.8" />],
  [/chatgpt|openai/i, <path key="p" d="M3 4.5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H7.5L4.5 13v-2.6A2 2 0 0 1 3 8.5z" />],
  [/cursor/i, <path key="p" d="M3.5 2.8 12.8 7 8.6 8.6 7 12.8z" />],
  [/^athena$/i, <path key="p" d="M3 13.5V8M8 13.5V3M13 13.5V6" />],
]
const PLAIN = <path d="M6 2.5v3M10 2.5v3M4 5.5h8v2.7a4 4 0 0 1-8 0zM8 12.2v1.8" />

/** A plain symbol for an AI app, not the company's logo. */
export function AgentIcon({ name, large }: { name: string; large?: boolean }) {
  return (
    <span aria-hidden className={cx("inline-flex shrink-0 items-center justify-center rounded-[9px] bg-(--raised) text-(--fg) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_8%,transparent)]", large ? "size-9" : "size-8")}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="size-[17px]">
        {PATHS.find(([pattern]) => pattern.test(name))?.[1] ?? PLAIN}
      </svg>
    </span>
  )
}
