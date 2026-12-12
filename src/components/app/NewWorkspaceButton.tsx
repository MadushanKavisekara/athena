
import * as React from "react"
import { RiAddLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { NewWorkspaceDialog } from "./NewWorkspaceDialog"

export function NewWorkspaceButton({
  label = "New workspace",
  variant = "secondary",
}: {
  label?: string
  variant?: "primary" | "secondary"
}) {
  const [open, setOpen] = React.useState(false)

  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <RiAddLine className="-ml-1 size-4" aria-hidden />
        {label}
      </Button>
      <NewWorkspaceDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
