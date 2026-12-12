import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { AiPatternsForm } from "@/components/app/AiPatternsForm"
import { getActiveWorkspace } from "@/lib/workspace"
import { getAiReferrerPatterns } from "@/db/settings"
import { pageTitle } from "@/lib/pageTitle"

const loadAiSettings = createServerFn().handler(async () => {
  const user = await requireUser()
  const { workspace } = await getActiveWorkspace()
  if (!workspace) return null
  return { patterns: await getAiReferrerPatterns(user.email) }
})

export const Route = createFileRoute("/_main/settings/ai")({
  loader: () => loadAiSettings(),
  head: () => pageTitle("AI search"),
  pendingComponent: () => <PageSkeleton sections={["table"]} bare />,
  component: AiSettingsPage,
})

function AiSettingsPage() {
  const data = Route.useLoaderData()
  if (!data) return null

  return (
    <>
      <Panel
        title="Referrer hostnames"
        description="Used across your workspaces."
      >
        <AiPatternsForm patterns={data.patterns} />
      </Panel>
    </>
  )
}
