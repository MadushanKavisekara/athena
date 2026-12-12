import { createFileRoute } from "@tanstack/react-router"
import { requireWorkspaceAccess } from "@/lib/auth/access"
import { importGscExportZip } from "@/db/gscExport"
import { currentUser } from "@/lib/auth/users"
import { isSameOrigin } from "@/lib/appOrigin"
import { boundedFormData } from "@/lib/requestBody"
import { consumeRequestLimit, REQUEST_LIMITS, requestLimitResponse } from "@/lib/requestLimits"

/** Imports a Search Console export ZIP. */
export const Route = createFileRoute("/api/import/gsc")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await currentUser()
        if (!user) return Response.json({ error: "Sign in first." }, { status: 401 })
        if (!isSameOrigin(request)) return Response.json({ error: "Use this installation's address." }, { status: 403 })
        try { await consumeRequestLimit("upload", user.email, REQUEST_LIMITS.upload) } catch (error) {
          return requestLimitResponse(error)
        }
        try {
          const contentLength = Number(request.headers.get("content-length"))
          if (Number.isFinite(contentLength) && contentLength > 22 * 1024 * 1024) {
            return Response.json({ error: "Choose a Search Console ZIP under 20 MB." }, { status: 413 })
          }
          const form = await boundedFormData(request, 22 * 1024 * 1024)
          const workspaceId = form.get("workspaceId")
          const file = form.get("file")
          if (typeof workspaceId !== "string" || !workspaceId || !(file instanceof File)) {
            return Response.json({ error: "Choose a workspace and a ZIP file." }, { status: 400 })
          }
          if (!file.name.toLowerCase().endsWith(".zip") || file.size > 20 * 1024 * 1024) {
            return Response.json({ error: "Choose a Search Console ZIP under 20 MB." }, { status: 400 })
          }
          await requireWorkspaceAccess(workspaceId)
          const result = await importGscExportZip({
            workspaceId,
            filename: file.name,
            bytes: new Uint8Array(await file.arrayBuffer()),
          })
          return Response.json(result)
        } catch (error) {
          const message = error instanceof Error && !/query|sql|database|postgres|password|connection|ENCRYPTION|decrypt/i.test(error.message)
            ? error.message : "Could not import this export. Check the file and try again."
          return Response.json({ error: message }, { status: 400 })
        }
      },
    },
  },
})
