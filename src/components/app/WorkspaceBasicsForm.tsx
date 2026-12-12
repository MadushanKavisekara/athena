
import { useActionState } from "react"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { LANGUAGES, MARKETS } from "@/lib/dataforseo/types"
import { updateWorkspaceBasics } from "@/actions/workspaces"
import { StatusMessage } from "./StatusMessage"
import type { Workspace } from "@/db/schema"

export function WorkspaceBasicsForm({ workspace }: { workspace: Workspace }) {
  const [state, action, pending] = useActionState(updateWorkspaceBasics, null)

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={workspace.id} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="ws-name">Name</Label>
          <Input
            id="ws-name"
            name="name"
            defaultValue={workspace.name}
            className="mt-1.5"
            required
          />
        </div>
        <div>
          <Label htmlFor="ws-domain">Domain</Label>
          <Input
            id="ws-domain"
            name="domain"
            defaultValue={workspace.domain}
            className="mt-1.5"
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="ws-market">Market</Label>
          <SelectNative
            id="ws-market"
            name="marketLocationCode"
            defaultValue={String(workspace.marketLocationCode)}
            className="mt-1.5"
          >
            {MARKETS.map((m) => (
              <option key={m.code} value={m.code}>{m.name}</option>
            ))}
          </SelectNative>
        </div>
        <div>
          <Label htmlFor="ws-language">Language</Label>
          <SelectNative
            id="ws-language"
            name="marketLanguageCode"
            defaultValue={workspace.marketLanguageCode}
            className="mt-1.5"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </SelectNative>
        </div>
      </div>
      <p className="-mt-1 text-xs text-(--muted-2)">
        Keyword, competitor, backlink and search-results research start in this country and language.
      </p>

      <div className="flex items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Save changes
        </Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}
