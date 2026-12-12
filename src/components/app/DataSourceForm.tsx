
import { useActionState } from "react"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { saveDataSource } from "@/actions/workspaces"
import { StatusMessage } from "./StatusMessage"
import type { DataSourceDef } from "@/lib/dataSources"
import type { Workspace } from "@/db/schema"

/**
 * Renders one data source's fields, from the registry, in Settings, Integrations.
 * Setup uses its own dialog, but both read the same field definitions so the
 * two cannot describe a source differently.
 */
export function DataSourceForm({
  source,
  workspace,
}: {
  source: DataSourceDef
  workspace: Workspace
}) {
  const [state, action, pending] = useActionState(saveDataSource, null)

  const current = (key: string) =>
    (workspace as unknown as Record<string, string | null>)[key] ?? ""

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="workspaceId" value={workspace.id} />
      <input type="hidden" name="sourceId" value={source.id} />

      {source.fields.length > 0 ? (
        <div className="space-y-4">
          {source.fields.map((field) => (
            <div key={field.key}>
              <Label htmlFor={`${source.id}-${field.key}`}>{field.label}</Label>
              {field.type === "select" ? (
                <SelectNative
                  id={`${source.id}-${field.key}`}
                  name={field.key}
                  defaultValue={current(field.key)}
                  className="mt-1.5"
                >
                  {field.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </SelectNative>
              ) : (
                <Input
                  id={`${source.id}-${field.key}`}
                  name={field.key}
                  defaultValue={current(field.key)}
                  placeholder={field.placeholder}
                  className="mt-1.5"
                />
              )}
              {field.help && (
                <p className="mt-1.5 text-xs text-(--muted-2) dark:text-(--fg-3)">
                  {field.help}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-(--fg-3) dark:text-(--fg-3)">
          Nothing to enter here. The defaults cover it.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Save changes
        </Button>
        <StatusMessage state={state} />
      </div>

    </form>
  )
}
