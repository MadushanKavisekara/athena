import { EditOnly } from "@/components/app/Access"
import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageHeader } from "@/components/app/PageHeader"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { Panel } from "@/components/app/Panel"
import { AddAnnotationDialog } from "@/components/app/AnnotationForm"
import { AnnotationList } from "@/components/app/AnnotationList"
import { getPageWorkspace } from "@/lib/workspace"
import { getAnnotations } from "@/db/queries"
import { toISO, latestCompleteDate } from "@/lib/dates"
import { pageTitle } from "@/lib/pageTitle"

const loadAnnotations = createServerFn().handler(async () => {
  await requireUser()
  const { workspace } = await getPageWorkspace("/annotations")
  if (!workspace) return null

  const annotations = await getAnnotations(workspace.id)
  return {
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    defaultDate: toISO(latestCompleteDate()),
    annotations,
  }
})

export const Route = createFileRoute("/_main/annotations")({
  loader: () => loadAnnotations(),
  head: () => pageTitle("Annotations"),
  pendingComponent: () => <PageSkeleton title="Annotations" sections={["table"]} />,
  component: AnnotationsPage,
})

function AnnotationsPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspaceId, workspaceName, defaultDate, annotations } = data

  return (
    <>
      <PageHeader title="Annotations" />

      <Panel
        title="Timeline"
        actions={
          <EditOnly>
            <AddAnnotationDialog
              workspaceId={workspaceId}
              workspaceName={workspaceName}
              defaultDate={defaultDate}
            />
          </EditOnly>
        }
      >
        <AnnotationList annotations={annotations} />
      </Panel>
    </>
  )
}
