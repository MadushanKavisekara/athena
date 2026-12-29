
import * as React from "react"
import { Button } from "@/components/Button"
import { switchWorkspace } from "@/lib/switchWorkspace"

export function SwitchWorkspaceButton({ slug }: { slug: string }) {
  const [pending, start] = React.useTransition()

  return (
    <Button
      variant="secondary"
      className="shrink-0"
      isLoading={pending}
      onClick={() =>
        start(async () => {
          await switchWorkspace(slug)
        })
      }
    >
      Switch to this
    </Button>
  )
}
