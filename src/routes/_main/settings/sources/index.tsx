import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { redirect } from "@/server/request"

/** Connections moved to Settings, Integrations. Old links land there. */
const toDataPage = createServerFn().handler(async () => {
  await requireUser()
  redirect("/settings/integrations")
})

export const Route = createFileRoute("/_main/settings/sources/")({
  loader: () => toDataPage(),
})
