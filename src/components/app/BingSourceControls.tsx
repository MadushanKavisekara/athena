import { Button } from "@/components/Button"
import { syncSourceNow } from "@/actions/sync"
import { removeBingKey, chooseBingSite } from "@/actions/bing"
import { BingKeyForm } from "./BingKeyForm"
import type { Workspace } from "@/db/schema"

/** What Settings, Integrations loads about the person's Bing account. */
export type BingAccount = {
  /** Whether a Bing API key is saved. The key itself never leaves the server. */
  hasKey: boolean
  sites: string[]
  sitesError: string | null
}

export function BingSourceControls({
  workspace,
  bing,
}: {
  workspace: Pick<Workspace, "id" | "bingSiteUrl">
  bing: BingAccount
}) {
  const { hasKey, sites, sitesError } = bing

  return (
    <div className="mt-4 space-y-4 border-t border-(--line) pt-4 dark:border-(--line)">
      {hasKey ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-(--good-text)">API key saved</span>
          <span className="text-xs text-(--muted-2)">(used by your workspaces)</span>
          <form action={removeBingKey}>
            <Button type="submit" variant="ghost" className="text-xs">
              Remove key
            </Button>
          </form>
        </div>
      ) : (
        <BingKeyForm />
      )}

      {sitesError && <p className="text-xs text-(--bad-text)">{sitesError}</p>}

      {sites.length > 0 && (
        <div>
          <p className="text-xs text-(--fg-3)">Sites on your Bing account</p>
          <ul className="mt-2 space-y-1.5">
            {sites.map((site) => {
              const active = site === workspace.bingSiteUrl
              return (
                <li key={site} className="flex items-center justify-between gap-3 text-sm">
                  <span className={active ? "text-(--fg)" : "text-(--fg-3)"}>{site}</span>
                  {active ? (
                    <span className="text-xs text-(--good-text)">In use</span>
                  ) : (
                    <form action={chooseBingSite}>
                      <input type="hidden" name="workspaceId" value={workspace.id} />
                      <input type="hidden" name="siteUrl" value={site} />
                      <Button type="submit" variant="secondary" className="text-xs">
                        Use this site
                      </Button>
                    </form>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {hasKey && workspace.bingSiteUrl && (
        <form action={syncSourceNow}>
          <input type="hidden" name="workspaceId" value={workspace.id} />
          <input type="hidden" name="provider" value="bing" />
          <Button type="submit" variant="secondary">Sync now</Button>
        </form>
      )}
    </div>
  )
}
