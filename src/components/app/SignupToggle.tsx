import { useState, useTransition } from "react"
import { setSignup } from "@/actions/people"
import { Button } from "@/components/Button"
import { StatusMessage } from "./StatusMessage"
import type { ActionResult } from "@/actions/metrics"

/** The owner's switch between open sign-up and approving people from the waitlist. */
export function SignupToggle({ open }: { open: boolean }) {
  const [state, setState] = useState<ActionResult | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <div className="space-y-3">
      <p className="text-sm text-(--fg)">
        {open ? "Open: anyone with a Google account can create an account." : "Closed: only people on the list below can sign in. Everyone else joins the waitlist."}
      </p>
      <Button
        variant="secondary"
        isLoading={pending}
        onClick={() => startTransition(async () => setState(await setSignup(!open)))}
      >
        {open ? "Close sign-up" : "Open sign-up"}
      </Button>
      <StatusMessage state={state} />
    </div>
  )
}
