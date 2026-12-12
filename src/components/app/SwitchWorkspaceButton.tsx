
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import { Button } from "@/components/Button"
import { setActiveWorkspace } from "@/actions/workspace"

export function SwitchWorkspaceButton({ slug }: { slug: string }) {
  const router = useRouter()
  const [pending, start] = React.useTransition()

  return (
    <Button
      variant="secondary"
      className="shrink-0"
      isLoading={pending}
      onClick={() =>
        start(async () => {
          await setActiveWorkspace(slug)
          router.refresh()
        })
      }
    >
      Switch to this
    </Button>
  )
}
