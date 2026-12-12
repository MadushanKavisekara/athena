import Link from "@/lib/router/link"
import { Button } from "@/components/Button"
import { syncSourceNow } from "@/actions/sync"
import type { SourceStatus } from "@/lib/dataSources"

export function GoogleSourceControls({
  workspaceId,
  provider,
  status,
}: {
  workspaceId: string
  provider: "gsc" | "ga4"
  status: SourceStatus
}) {
  const connected = status === "connected"
  // After a failed update the grant may still be fine, so "Sync now" stays
  // available to try again alongside "Reconnect Google".
  const canSync = connected || status === "error"

  return (
    <div className="mt-4 flex flex-wrap gap-2 border-t border-(--line) pt-4 dark:border-(--line)">
      <Button asChild variant={canSync ? "secondary" : "primary"}>
        <Link href={`/api/auth/google/start?workspaceId=${workspaceId}${provider === "ga4" ? "&analytics=1" : ""}`}>
          {canSync ? "Reconnect Google" : "Connect Google"}
        </Link>
      </Button>
      {canSync && (
        <>
          <Button asChild variant="secondary">
            <Link href="/settings/integrations/google">Choose property</Link>
          </Button>
          <form action={syncSourceNow}>
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="provider" value={provider} />
            <Button type="submit" variant="secondary">Sync now</Button>
          </form>
        </>
      )}
      {status === "configured" && (
        <p className="basis-full text-xs text-(--muted-2) dark:text-(--fg-3)">
          Google hasn&apos;t given Athena permission to read this yet. Press Connect Google once. After that,
          new numbers arrive every morning by themselves.
        </p>
      )}
    </div>
  )
}
