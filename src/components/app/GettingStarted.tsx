import Link from "@/lib/router/link"
import { Button } from "@/components/Button"
import { Panel } from "./Panel"

export type SetupState = "connect-google" | "pick-property" | "first-update" | "add-data"

const COPY: Record<SetupState, { title: string; body: string }> = {
  "connect-google": {
    title: "Connect Google to see your numbers",
    body: "Sign in to Google and pick your site. Athena then collects up to 16 months of Search Console history, usually within the hour. It only reads your data.",
  },
  "pick-property": {
    title: "Pick your Search Console site",
    body: "Google is connected. Choose which Search Console site belongs to this workspace, and Athena collects its history, usually within the hour.",
  },
  "first-update": {
    title: "Your first update is on its way",
    body: "Athena is collecting your Search Console history. It usually arrives within the hour, and this page fills in by itself. After that, new numbers arrive every morning.",
  },
  "add-data": {
    title: "No numbers yet",
    body: "Connect Search Console or Bing, or upload an export, in Settings, Integrations.",
  },
}

/** Shown on the Overview only while a website has no numbers at all, so a new user knows the next step. */
export function GettingStarted({ state, workspaceId }: { state: SetupState; workspaceId: string }) {
  const { title, body } = COPY[state]
  return (
    <Panel className="mb-3" title={title}>
      <p className="max-w-2xl text-sm text-(--fg-3) dark:text-(--fg-3)">{body}</p>
      {state !== "first-update" && (
        <div className="mt-4 flex flex-wrap gap-2">
          {state === "connect-google" && (
            <Button asChild>
              {/* A full page visit: Google's sign-in can't open inside the app. */}
              <a href={`/api/auth/google/start?workspaceId=${encodeURIComponent(workspaceId)}`}>Connect Google</a>
            </Button>
          )}
          {state === "pick-property" && (
            <Button asChild>
              <Link href={`/settings/integrations/google?workspaceId=${encodeURIComponent(workspaceId)}`}>Choose your site</Link>
            </Button>
          )}
          <Button asChild variant={state === "add-data" ? "primary" : "secondary"}>
            <Link href="/settings/integrations">Open Integrations</Link>
          </Button>
        </div>
      )}
    </Panel>
  )
}
