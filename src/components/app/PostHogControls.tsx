import { useActionState, useTransition, useState } from "react"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { connectPostHog, disconnectPostHog } from "@/actions/posthog"
import { syncSourceNow } from "@/actions/sync"
import type { PostHogSummary } from "@/lib/posthog/credentials"
import { StatusMessage, type Status } from "./StatusMessage"
import { VisitorSetupForm } from "./visitors/VisitorSetupForm"

const REGION_LABEL = { us: "US Cloud", eu: "EU Cloud" } as const

/** Connect a PostHog Cloud project: region, project ID and a personal key. */
export function PostHogControls({ workspaceId, summary }: { workspaceId: string; summary: PostHogSummary }) {
  const [state, action, pending] = useActionState(connectPostHog, null)
  const [removeStatus, setRemoveStatus] = useState<Status>(null)
  const [removing, startRemove] = useTransition()

  const form = (
    <form action={action} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="posthog-region">Where it's hosted</Label>
          <SelectNative id="posthog-region" name="region" defaultValue={summary.region ?? "us"} className="mt-1.5">
            <option value="us">US Cloud (us.posthog.com)</option>
            <option value="eu">EU Cloud (eu.posthog.com)</option>
          </SelectNative>
        </div>
        <div>
          <Label htmlFor="posthog-project">Project ID</Label>
          <Input
            id="posthog-project"
            name="projectId"
            inputMode="numeric"
            required
            defaultValue={summary.projectId ?? ""}
            placeholder="12345"
            className="mt-1.5"
          />
        </div>
      </div>
      <div>
        <Label htmlFor="posthog-key">Personal API key</Label>
        <Input id="posthog-key" name="apiKey" type="password" autoComplete="off" required className="mt-1.5" placeholder="phx_..." />
        <p className="mt-1.5 text-xs text-(--muted-2)">
          In PostHog, open Settings, then Personal API keys, then Create personal API key. Give it
          the <span className="font-medium text-(--fg-3)">Query Read</span> and{" "}
          <span className="font-medium text-(--fg-3)">Session recording Read</span> permissions for
          this project. The project ID is in Settings, Project.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>
          {pending ? "Checking and loading" : "Check and connect"}
        </Button>
        <StatusMessage state={state} />
      </div>
      <p className="text-xs text-(--muted-2)">
        Athena reads visits, bookings and recordings and never changes anything in PostHog. The first
        connection loads up to 16 months of history, which can take a minute.
      </p>
    </form>
  )

  return (
    <div className="max-w-2xl space-y-5">
      {summary.connected && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-(--good-text)">
            Project {summary.projectId} on {REGION_LABEL[summary.region]}
          </span>
          <form action={syncSourceNow}>
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="provider" value="posthog" />
            <Button type="submit" variant="secondary">Sync now</Button>
          </form>
          <Button
            variant="ghost"
            className="text-xs"
            isLoading={removing}
            onClick={() => startRemove(async () => setRemoveStatus(await disconnectPostHog(workspaceId)))}
          >
            Disconnect
          </Button>
          <StatusMessage state={removeStatus} />
        </div>
      )}
      {summary.connected && <VisitorSetupForm workspaceId={workspaceId} />}
      {summary.connected ? (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Replace the key or project</summary>
          <div className="mt-4">{form}</div>
        </details>
      ) : (
        form
      )}
    </div>
  )
}
