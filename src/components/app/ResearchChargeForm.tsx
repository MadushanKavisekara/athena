
import { useActionState } from "react"
import { recordResearchCharge } from "@/actions/dataforseo"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { Button } from "@/components/Button"
import { StatusMessage } from "./StatusMessage"

export function ResearchChargeForm({ workspaceId, id }: { workspaceId: string; id: string }) {
  const [state, action, pending] = useActionState(recordResearchCharge, null)
  return <details className="my-4 text-sm">
    <summary className="cursor-pointer text-(--accent)">Resolve an unknown charge</summary>
    <form action={action} className="mt-3 space-y-3 rounded-lg border border-(--line) p-4">
      <input type="hidden" name="workspaceId" value={workspaceId} /><input type="hidden" name="id" value={id} />
      <p className="text-xs text-(--fg-3)">After two minutes, check this request in <a href="https://app.dataforseo.com/" target="_blank" rel="noreferrer" className="text-(--accent) underline">DataForSEO usage</a> and record the actual charge. Enter zero only if the provider confirms no charge.</p>
      <div><Label htmlFor="research-actual-cost">Verified charge (USD)</Label><Input id="research-actual-cost" name="cost" type="number" required min="0" max="100" step="0.000001" className="mt-1.5 max-w-48" /></div>
      <label className="flex items-start gap-2 text-xs"><input name="verified" type="checkbox" required className="mt-0.5" />I checked this request in my provider usage history.</label>
      <Button variant="secondary" type="submit" isLoading={pending}>Record charge</Button>
      <StatusMessage state={state} />
    </form>
  </details>
}
