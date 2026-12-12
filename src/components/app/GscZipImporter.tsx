
import { useState } from "react"
import { useRouter } from "@/lib/router/navigation"
import { Button } from "@/components/Button"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"

type WorkspaceChoice = { id: string; name: string; domain: string }
type ImportResponse = {
  alreadyImported?: boolean
  days?: number
  breakdownRows?: number
  skippedFacts?: number
  workspaceName?: string
  error?: string
}

export function GscZipImporter({
  workspaces,
  activeWorkspaceId,
}: {
  workspaces: WorkspaceChoice[]
  activeWorkspaceId: string
}) {
  const router = useRouter()
  const [workspaceId, setWorkspaceId] = useState(activeWorkspaceId)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportResponse | null>(null)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || busy) return
    setBusy(true)
    setResult(null)
    const workspaceName = workspaces.find((workspace) => workspace.id === workspaceId)?.name
    try {
      const form = new FormData()
      form.set("workspaceId", workspaceId)
      form.set("file", file)
      const response = await fetch("/api/import/gsc", { method: "POST", body: form })
      const payload = (await response.json()) as ImportResponse
      setResult({ ...payload, workspaceName })
      if (response.ok && !payload.alreadyImported) router.refresh()
    } catch {
      setResult({ error: "Upload failed. Please try again." })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-(--fg-3)">
        Upload the complete Performance on Search ZIP from Search Console. The daily chart and all five breakdowns are imported together. Use an unfiltered Web export.
      </p>
      <div>
        <Label htmlFor="gsc-workspace">Destination workspace</Label>
        <SelectNative
          id="gsc-workspace"
          value={workspaceId}
          onChange={(event) => setWorkspaceId(event.target.value)}
          className="mt-1.5"
        >
          {workspaces.map((workspace) => (
            <option key={workspace.id} value={workspace.id}>
              {workspace.name} ({workspace.domain})
            </option>
          ))}
        </SelectNative>
      </div>
      <div>
        <Label htmlFor="gsc-zip">Search Console ZIP</Label>
        <input
          id="gsc-zip"
          type="file"
          accept=".zip,application/zip"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null)
            setResult(null)
          }}
          className="mt-1.5 block w-full rounded-md border border-(--line-strong) bg-(--line) p-2 text-sm text-(--fg-2) file:mr-3 file:rounded file:border-0 file:bg-(--line-strong) file:px-3 file:py-1 file:text-(--fg)"
        />
      </div>
      <Button type="submit" disabled={!file || busy} isLoading={busy}>
        Import complete export
      </Button>
      {result?.error && <p role="alert" className="text-sm text-(--bad-text)">{result.error}</p>}
      {result && !result.error && (
        <p role="status" className="text-sm text-(--good-text)">
          {result.alreadyImported
            ? `This ZIP has already been imported into ${result.workspaceName ?? "this workspace"}.`
            : `Imported into ${result.workspaceName ?? "the selected workspace"}: ${result.days} daily rows and ${result.breakdownRows} breakdown rows.${result.skippedFacts ? ` ${result.skippedFacts} daily values kept their higher-priority source.` : ""}`}
        </p>
      )}
    </form>
  )
}
