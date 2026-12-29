import * as React from "react"
import { RiCloseLine } from "@remixicon/react"
import { changeAgent, disconnectAgent } from "@/actions/agents"
import { Button } from "@/components/Button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/Dialog"
import { Input } from "@/components/Input"
import type { AccessLevel } from "@/lib/access"
import { cx, focusRing } from "@/lib/utils"
import { AgentAccess, AgentIcon, limitsInput, type AgentLimits, type AgentSite } from "./AgentAccess"
import { Panel } from "./Panel"
import { selectedSurface } from "./selected"
import { StatusMessage, type Status } from "./StatusMessage"

type Agent = {
  id: string
  name: string
  /** "claude.ai" or "On a computer" */
  from: string
  /** "Last used 21 Dec" */
  seen: string
  level: AccessLevel
  /** Null means every website. */
  workspaceIds: string[] | null
}

/** The way in for each AI app. Kept general, since their menus move around. */
const APPS: { name: string; steps: (address: string) => React.ReactNode[] }[] = [
  { name: "Claude", steps: () => [
    <>In Claude, open <B>Settings</B>, then <B>Connectors</B>.</>,
    <>Choose <B>Add custom connector</B> and paste the address.</>,
    <>Press <B>Connect</B>. Athena opens and asks what Claude may see.</>,
  ] },
  { name: "ChatGPT", steps: () => [
    <>In ChatGPT, open <B>Settings</B>, then <B>Apps</B>. Turn on <B>Developer mode</B> under Advanced settings.</>,
    <>Press <B>Create</B>, paste the address and choose <B>OAuth</B>.</>,
    <>Athena opens and asks what ChatGPT may see.</>,
  ] },
  { name: "Claude Code", steps: (address) => [
    <>Run this in your terminal:<Copy label="Command for Claude Code" value={`claude mcp add --transport http athena ${address}`} secondary className="mt-1.5" /></>,
    <>Type <B>/mcp</B> in Claude Code, pick <B>athena</B> and sign in.</>,
    <>Athena opens and asks what Claude Code may see.</>,
  ] },
  { name: "Cursor", steps: () => [
    <>In Cursor, open <B>Settings</B>, then <B>Tools &amp; MCP</B>, and add a new server.</>,
    <>Paste the address as its <B>url</B>.</>,
    <>Press <B>Connect</B>. Athena opens and asks what Cursor may see.</>,
  ] },
]

const B = ({ children }: { children: React.ReactNode }) => <strong className="font-medium text-(--fg)">{children}</strong>

const EXAMPLES = [
  "Which pages lost the most clicks this month, and why?",
  "What should I write next, going by my keywords?",
  "What are the three most important fixes from my last audit?",
]

function Copy({ label, value, secondary, className }: { label: string; value: string; secondary?: boolean; className?: string }) {
  const [state, setState] = React.useState<"idle" | "copied" | "failed">("idle")
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setState("copied")
      setTimeout(() => setState("idle"), 1600)
    } catch { setState("failed") }
  }
  return (
    <div className={className}>
      <div className="flex gap-2">
        <Input readOnly value={value} aria-label={label} onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 font-mono" />
        <Button variant={secondary ? "secondary" : "primary"} onClick={copy}>{state === "copied" ? "Copied" : "Copy"}</Button>
      </div>
      {state === "failed" && <p role="alert" className="mt-1.5 text-[12.5px] leading-[17px] text-(--bad-text)">Couldn&apos;t copy. Select the text and copy it yourself.</p>}
    </div>
  )
}

function sitesText(agent: Agent, sites: AgentSite[]) {
  if (!agent.workspaceIds) return "Every website"
  const names = sites.filter((site) => agent.workspaceIds!.includes(site.id)).map((site) => site.name)
  return names.length === 0 ? "No websites" : names.length === 1 ? names[0] : `${names.length} websites`
}

/** Settings, AI agents: how to connect one, and the ones already connected. */
export function AgentSettings({ address, agents, sites }: { address: string; agents: Agent[]; sites: AgentSite[] }) {
  const [app, setApp] = React.useState(APPS[0])
  const [open, setOpen] = React.useState<Agent | null>(null)
  const [status, setStatus] = React.useState<Status>(null)

  return (
    <>
      <Panel title="Connect an AI agent" description="Let Claude, ChatGPT and others answer questions from your Athena numbers.">
        <p className="mb-2 text-[13px] leading-[18px] font-medium text-(--fg)">Athena&apos;s address</p>
        <Copy label="Address for AI agents" value={address} />
        <div role="group" aria-label="Your AI app" className="mt-4 inline-flex h-[34px] max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-surface p-0.5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_6%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {APPS.map((option) => (
            <button
              key={option.name}
              type="button"
              aria-pressed={option === app}
              onClick={() => setApp(option)}
              className={cx("flex h-full shrink-0 items-center rounded-md px-3 text-xs font-medium whitespace-nowrap", option === app ? selectedSurface : "text-(--muted-2) hover:text-(--fg)", focusRing)}
            >
              {option.name}
            </button>
          ))}
        </div>
        <ol className="mt-3.5 grid gap-[9px]">
          {app.steps(address).map((step, index) => (
            <li key={`${app.name}-${index}`} className="flex gap-2.5 text-[13.5px] leading-5 text-(--fg-2)">
              <span aria-hidden className="size-5 shrink-0 rounded-full bg-(--raised) text-center text-[11.5px] font-medium text-(--fg-3)">{index + 1}</span>
              <div className="min-w-0 flex-1">{step}</div>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel
        className="mt-4"
        title="Connected agents"
        description="What each one can see and do. You can stop it at any time."
        footer={agents.length > 0 && "Agents never see your settings, connected accounts, visitors or recordings."}
      >
        {agents.length === 0 ? (
          <>
            <p className="text-[13px] leading-5 text-(--muted)">Nothing connected yet. Once one is, you can ask it things like:</p>
            <ul className="mt-2 grid gap-1.5">
              {EXAMPLES.map((example) => <li key={example} className="text-[13.5px] leading-[19px] text-(--fg-2)">&ldquo;{example}&rdquo;</li>)}
            </ul>
          </>
        ) : (
          <ul className="divide-y divide-(--line)">
            {agents.map((agent) => (
              <li key={agent.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0 sm:flex-nowrap">
                <AgentIcon name={agent.name} />
                <div className="min-w-0 flex-[1_1_calc(100%-44px)] sm:flex-1">
                  <p className="truncate text-sm leading-5 text-(--fg)">{agent.name}</p>
                  <p className="truncate text-xs leading-4 text-(--muted)">{agent.from} · {agent.seen}</p>
                </div>
                <div className="min-w-0 flex-1 pl-11 sm:w-[210px] sm:flex-none sm:pl-0">
                  <p className="truncate text-sm leading-5 text-(--fg-2)">{agent.level === "edit" ? "Can edit" : "Can view"}</p>
                  <p className="truncate text-xs leading-4 text-(--muted)">{sitesText(agent, sites)}</p>
                </div>
                <div className="flex shrink-0 justify-end sm:w-[78px]">
                  <Button variant="secondary" aria-label={`Change what ${agent.name} can do`} onClick={() => { setStatus(null); setOpen(agent) }}>Change</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <StatusMessage state={status} className="mt-3" />
      </Panel>

      <Dialog open={open !== null} onOpenChange={(next) => { if (!next) setOpen(null) }}>
        {open && <AgentWindow key={open.id} agent={open} sites={sites} onDone={(done) => { setOpen(null); setStatus(done) }} />}
      </Dialog>
    </>
  )
}

function AgentWindow({ agent, sites, onDone }: { agent: Agent; sites: AgentSite[]; onDone: (status: Status) => void }) {
  const [limits, setLimits] = React.useState<AgentLimits>({
    level: agent.level, every: agent.workspaceIds === null, sites: agent.workspaceIds ?? sites.map((site) => site.id),
  })
  const [removing, setRemoving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()
  const run = (task: () => Promise<Status>) => start(async () => {
    try {
      const result = await task()
      if (result && !result.ok) setError(result.error)
      else onDone(result)
    } catch { setError("Something went wrong. Please try again.") }
  })
  const problem = error && <p role="alert" className="px-4 pb-3 text-[12.5px] leading-[17px] text-(--bad-text) sm:px-5">{error}</p>
  const foot = "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-(--line) px-4 py-3 sm:px-5"

  return (
    <DialogContent className="flex max-h-[min(800px,calc(100dvh-24px))] w-[calc(100vw-24px)] max-w-[560px] flex-col overflow-hidden p-0">
      <div className="flex items-start gap-3 px-4 pt-4 sm:px-5 sm:pt-[18px]">
        {!removing && <AgentIcon name={agent.name} />}
        <div className="min-w-0">
          <DialogTitle className="truncate text-base leading-[22px] font-semibold text-(--fg)">{removing ? `Disconnect ${agent.name}?` : agent.name}</DialogTitle>
          <DialogDescription className="mt-0.5 text-[13px] leading-[18px] break-words text-(--muted) dark:text-(--muted)">
            {removing ? "It stops working straight away. Anything it added stays." : `${agent.from} · ${agent.seen}`}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <button type="button" aria-label="Close" className={cx("-mt-[3px] -mr-1.5 ml-auto flex size-7 shrink-0 items-center justify-center rounded-lg text-(--muted) hover:bg-(--ink)/[0.06] hover:text-(--fg)", focusRing)}>
            <RiCloseLine className="size-[18px]" aria-hidden />
          </button>
        </DialogClose>
      </div>
      {removing ? (
        <div className="mt-5">
          {problem}
          <div className={foot}>
            <Button variant="secondary" disabled={pending} onClick={() => setRemoving(false)}>Keep it</Button>
            <Button variant="secondary" isLoading={pending} onClick={() => run(() => disconnectAgent(agent.id))}><span className="text-(--bad-text)">Disconnect</span></Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-4 pt-4 pb-5 sm:px-5 sm:pt-[18px]">
            <AgentAccess limits={limits} sites={sites} onChange={(next) => { setError(null); setLimits(next) }} />
          </div>
          {problem}
          <div className={foot}>
            <Button variant="secondary" className="mr-auto" disabled={pending} onClick={() => setRemoving(true)}><span className="text-(--bad-text)">Disconnect</span></Button>
            <Button isLoading={pending} onClick={() => run(() => changeAgent(agent.id, limitsInput(limits)))}>Save</Button>
          </div>
        </>
      )}
    </DialogContent>
  )
}
