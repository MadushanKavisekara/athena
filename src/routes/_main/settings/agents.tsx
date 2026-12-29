import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { AgentSettings } from "@/components/app/AgentSettings"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { listAgentConnections } from "@/db/agents"
import { returnPlace } from "@/lib/agents/clients"
import { requireUser } from "@/lib/auth/access"
import { pageTitle } from "@/lib/pageTitle"
import { agentAddress } from "@/server/agents/oauth"
import { agentWebsites } from "@/server/agents/websites"

// Written out on the server so it reads the same in every time zone.
const day = (date: Date) => date.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)
  ? "today"
  : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })

const loadAgents = createServerFn().handler(async () => {
  const user = await requireUser()
  const [agents, sites] = await Promise.all([listAgentConnections(user.email), agentWebsites()])
  return {
    address: agentAddress(),
    sites: sites.map(({ workspace: { id, name, domain } }) => ({ id, name, domain })),
    agents: agents.map((agent) => ({
      id: agent.id,
      name: agent.clientName,
      from: returnPlace(agent.redirectUri).host ?? "On a computer",
      seen: agent.lastUsedAt ? `Last used ${day(agent.lastUsedAt)}` : `Connected ${day(agent.connectedAt!)}`,
      level: agent.level === "edit" ? "edit" as const : "view" as const,
      workspaceIds: agent.workspaceIds,
    })),
  }
})

export const Route = createFileRoute("/_main/settings/agents")({
  loader: () => loadAgents(),
  // An agent is approved in another tab, so never show an earlier visit's list.
  staleTime: 0,
  head: () => pageTitle("AI agents"),
  pendingComponent: () => <PageSkeleton sections={["form", "table"]} bare />,
  component: AgentsSettingsPage,
})

function AgentsSettingsPage() {
  return <AgentSettings {...Route.useLoaderData()} />
}
