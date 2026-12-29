import * as React from "react"
import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { RiArrowRightLine } from "@remixicon/react"
import { approveAgent, declineAgent } from "@/actions/agents"
import { AgentAccess, AgentIcon, limitsInput, type AgentLimits } from "@/components/app/AgentAccess"
import { Button } from "@/components/Button"
import { returnPlace } from "@/lib/agents/clients"
import { requireUser } from "@/lib/auth/access"
import { pageTitle } from "@/lib/pageTitle"
import { plainSearch, searchInput } from "@/lib/router/search"
import { readAuthorization } from "@/server/agents/oauth"
import { agentWebsites } from "@/server/agents/websites"

/** Where an AI app sends someone to approve it. Signed-out people sign in first. */
const loadApproval = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    const user = await requireUser()
    const request = await readAuthorization(params)
    if (request.status !== "ready") return null
    return {
      email: user.email,
      app: request.client.name,
      place: returnPlace(request.redirectUri),
      sites: (await agentWebsites()).map(({ workspace: { id, name, domain } }) => ({ id, name, domain })),
    }
  })

export const Route = createFileRoute("/oauth/authorize")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadApproval({ data: deps }),
  head: () => pageTitle("Connect an AI agent"),
  component: ApprovalPage,
})

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-(--bg) px-4 py-7">
      <div className="panel w-full max-w-[460px]">{children}</div>
    </main>
  )
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <div className="p-[22px]">
        <AgentIcon name="Athena" large />
        <h1 className="mt-3.5 text-lg leading-6 font-semibold tracking-[-0.01em] text-(--fg)">{title}</h1>
        <p className="mt-1 text-[13px] leading-[18px] text-(--muted)">{children}</p>
      </div>
    </Card>
  )
}

function ApprovalPage() {
  const data = Route.useLoaderData()
  const params = Route.useSearch()
  const [limits, setLimits] = React.useState<AgentLimits>(() => ({ level: "view", every: true, sites: data?.sites.map((site) => site.id) ?? [] }))
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<"yes" | "no" | null>(null)
  const [answered, setAnswered] = React.useState<"yes" | "no" | null>(null)

  if (!data) {
    return <Message title="This request can't be used">Something in it is missing or doesn&apos;t match the app that sent it. Start again from your AI app.</Message>
  }
  const { app, place } = data
  if (answered) {
    return (
      <Message title={answered === "yes" ? `${app} is connected` : "Nothing was connected"}>
        You can close this tab{answered === "yes" ? ". Change or disconnect it any time in Settings, AI agents" : ""}.
      </Message>
    )
  }

  const answer = async (choice: "yes" | "no") => {
    setError(null)
    setBusy(choice)
    try {
      const result = choice === "yes" ? await approveAgent(params, limitsInput(limits)) : await declineAgent(params)
      if (!result.ok) { setError(result.error); setBusy(null); return }
      window.location.assign(result.href)
      // An app on this computer takes over without replacing this page.
      if (place.trust === "computer") setTimeout(() => setAnswered(choice), 800)
    } catch {
      setError("Something went wrong. Please try again.")
      setBusy(null)
    }
  }

  return (
    <Card>
      <div className="px-[22px] pt-[22px]">
        <div className="flex items-center gap-2 text-(--dim)">
          {/* An unknown app doesn't get to wear a familiar symbol. */}
          <AgentIcon name={place.trust === "unknown" ? "" : app} large />
          <RiArrowRightLine className="size-4" aria-hidden />
          <AgentIcon name="Athena" large />
        </div>
        <h1 className="mt-3.5 text-lg leading-6 font-semibold tracking-[-0.01em] break-words text-(--fg)">Connect {app} to Athena?</h1>
        <p className="mt-1 text-[13px] leading-[18px] break-all text-(--muted)">Signed in as {data.email}</p>
      </div>
      <div className="flex flex-col gap-[18px] px-[22px] pt-[18px] pb-5">
        <AgentAccess limits={limits} sites={data.sites} onChange={(next) => { setError(null); setLimits(next) }} />
        {place.trust !== "known" && (
          <p className="rounded-[10px] bg-(--warn)/[0.09] px-3 py-2.5 text-[12.5px] leading-[18px] text-(--fg-2)">
            {place.trust === "computer"
              ? "This connects an app on your computer. Only go ahead if you just started this yourself."
              : <>Athena doesn&apos;t know this app. Connecting gives access to <strong className="font-medium break-all text-(--fg)">{place.host}</strong>. Only go ahead if you trust it.</>}
          </p>
        )}
        <p className="text-[12.5px] leading-[17px] text-(--muted)">
          It never sees your settings, connected accounts, visitors or recordings.{" "}
          {place.host && <>Next you go back to <span className="break-all text-(--fg)">{place.host}</span>. </>}
          You can disconnect it any time in Settings, AI agents.
        </p>
        {error && <p role="alert" className="text-[12.5px] leading-[17px] text-(--bad-text)">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-(--line) px-[22px] py-3.5">
        <Button variant="secondary" disabled={busy !== null} isLoading={busy === "no"} onClick={() => answer("no")}>Cancel</Button>
        <Button disabled={busy !== null} isLoading={busy === "yes"} onClick={() => answer("yes")}>Connect</Button>
      </div>
    </Card>
  )
}
