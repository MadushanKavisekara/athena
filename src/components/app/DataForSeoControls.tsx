
import { useActionState } from "react"
import Link from "@/lib/router/link"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { connectDataForSeo, changeDataForSeoLimit, disconnectDataForSeo } from "@/actions/dataforseo"
import { money, RESEARCH_KINDS, type ConnectionSummary } from "@/lib/dataforseo/types"
import { StatusMessage } from "./StatusMessage"

export function DataForSeoControls({ workspaceId, summary }: { workspaceId: string; summary: ConnectionSummary }) {
  const [state, action, pending] = useActionState(connectDataForSeo, null)
  const [limitState, limitAction, limitPending] = useActionState(changeDataForSeoLimit, null)
  const [disconnectState, disconnectAction, disconnectPending] = useActionState(disconnectDataForSeo, null)
  return (
    <div className="max-w-2xl space-y-5">
      <p className="text-sm text-(--fg-3)">
        Your connection and saved research are private to your login in this workspace.
        DataForSEO bills your account when you approve a collection in a Research tool.
      </p>
      {summary.connected && (
        <div className="space-y-3">
          <p className="text-sm">Connected as {summary.login}</p>
          <p className="text-xs text-(--fg-3)">Last checked balance: {summary.balance === null ? "Unknown" : money(summary.balance * 1_000_000)}.
            {summary.checkedAt && ` Checked ${new Date(summary.checkedAt).toLocaleString("en-US", { timeZone: "UTC" })} UTC.`}
          </p>
          <p className="text-xs text-(--fg-3)">Pricing available for: {summary.available.map((k) => RESEARCH_KINDS[k]).join(", ") || "None yet"}. Endpoint access is checked when you collect.</p>
          <Link href="/research/keywords" className="inline-block text-sm text-(--accent) underline">Open Keyword Explorer</Link>
          <form action={limitAction} className="space-y-2">
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <Label htmlFor="dfs-limit">Daily collection limit for this workspace (USD)</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input key={summary.dailyLimitMicros} id="dfs-limit" name="dailyLimit" type="number" min="0" max="100" step="0.01" required defaultValue={summary.dailyLimitMicros / 1_000_000} className="max-w-40" />
              <Button variant="secondary" type="submit" isLoading={limitPending}>Save limit</Button>
            </div>
            <p className="text-xs text-(--muted-2)">Used or reserved: {money(summary.usedMicros)}. Resets at midnight UTC. Uncertain charges stay reserved. Zero pauses collection.</p>
            <StatusMessage state={limitState} />
          </form>
        </div>
      )}
      <details open={!summary.connected}>
        <summary className="cursor-pointer text-sm font-medium">{summary.connected ? "Replace credentials" : "Connect your account"}</summary>
        <form action={action} className="mt-4 space-y-4">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <div>
            <Label htmlFor="dfs-login">API login</Label>
            <Input id="dfs-login" name="login" type="email" autoComplete="off" required className="mt-1.5" placeholder="you@example.com" />
          </div>
          <div>
            <Label htmlFor="dfs-password">API password</Label>
            <Input id="dfs-password" name="password" type="password" autoComplete="new-password" required className="mt-1.5" />
            <p className="mt-1.5 text-xs text-(--muted-2)">Use the API password from <a href="https://app.dataforseo.com/api-access" target="_blank" rel="noreferrer" className="text-(--accent) underline">DataForSEO API Access</a>. It differs from your website login password.</p>
          </div>
          <div>
            <Label htmlFor="dfs-initial-limit">Daily workspace limit (USD)</Label>
            <Input id="dfs-initial-limit" name="dailyLimit" type="number" min="0" max="100" step="0.01" required defaultValue={summary.dailyLimitMicros / 1_000_000} className="mt-1.5 max-w-40" />
          </div>
          <Button type="submit" isLoading={pending}>Verify and connect</Button>
          <StatusMessage state={state} />
        </form>
      </details>
      <p className="text-xs text-(--muted-2)">Athena checks account details without buying research. Workspace limits cover requests made here. You can also set an account-wide spending limit in DataForSEO.</p>
      {summary.connected && <form action={disconnectAction}>
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <Button variant="secondary" type="submit" isLoading={disconnectPending}>Disconnect account</Button>
      </form>}
      <StatusMessage state={disconnectState} />
    </div>
  )
}
