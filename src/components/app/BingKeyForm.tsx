
import { useActionState } from "react"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { saveBingKey } from "@/actions/bing"
import { StatusMessage } from "./StatusMessage"

export function BingKeyForm() {
  const [state, action, pending] = useActionState(saveBingKey, null)

  return (
    <form action={action} className="space-y-3">
      <div>
        <Label htmlFor="bing-api-key">Bing API key</Label>
        <Input
          id="bing-api-key"
          name="apiKey"
          type="password"
          autoComplete="off"
          className="mt-1.5"
        />
        <p className="mt-1.5 text-xs text-(--muted-2) dark:text-(--fg-3)">
          In Bing Webmaster Tools, open Settings (the gear, top right), then API
          access, then Generate API key. One key covers every site on your Bing
          account.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Save key
        </Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}
