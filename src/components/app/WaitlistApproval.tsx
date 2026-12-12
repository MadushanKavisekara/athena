import { useActionState } from "react"
import { addPerson } from "@/actions/people"
import { Button } from "@/components/Button"
import { StatusMessage } from "./StatusMessage"

export function WaitlistApproval({ email }: { email: string }) {
  const [state, action, pending] = useActionState(addPerson, null)
  return <form action={action} className="space-y-2">
    <input type="hidden" name="email" value={email} />
    <Button type="submit" variant="secondary" isLoading={pending} aria-label={`Approve access for ${email}`}>Approve access</Button>
    <StatusMessage state={state} />
  </form>
}
