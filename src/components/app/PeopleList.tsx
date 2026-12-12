
import { useActionState, useState, useTransition } from "react"
import { format } from "date-fns"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { addPerson, removePerson } from "@/actions/people"
import { Avatar } from "./Avatar"
import { StatusMessage, type Status } from "./StatusMessage"

type Person = {
  email: string
  role: string
  name: string | null
  lastSignInAt: Date | null
  avatarSrc: string | null
}

export function PeopleList({
  people,
  canManage,
  myEmail,
}: {
  people: Person[]
  canManage: boolean
  myEmail: string
}) {
  const [addState, addAction, adding] = useActionState(addPerson, null)
  const [removeState, setRemoveState] = useState<Status>(null)
  const [removing, startRemove] = useTransition()
  const [pendingEmail, setPendingEmail] = useState<string | null>(null)

  return (
    <div className="space-y-5">
      <ul className="divide-y divide-(--line)">
        {people.map((person) => (
          <li key={person.email} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <Avatar src={person.avatarSrc} name={person.name} email={person.email} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-(--fg)">
                {person.name ?? person.email}
                {person.email === myEmail && <span className="ml-1.5 text-xs text-(--muted-2)">(you)</span>}
              </p>
              <p className="truncate text-xs text-(--muted-2)">
                {person.name ? `${person.email} · ` : ""}
                {person.lastSignInAt
                  ? `Last signed in ${format(person.lastSignInAt, "d MMM yyyy")}`
                  : "Hasn't signed in yet"}
              </p>
            </div>
            {person.role === "owner" ? (
              <span className="text-xs text-(--muted-2)">Owner</span>
            ) : (
              canManage && (
                <Button
                  variant="secondary"
                  isLoading={removing && pendingEmail === person.email}
                  onClick={() => {
                    if (!confirm(`Remove ${person.email}? They won't be able to open the app.`)) return
                    setPendingEmail(person.email)
                    startRemove(async () => setRemoveState(await removePerson(person.email)))
                  }}
                >
                  Remove
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
      <StatusMessage state={removeState} />

      {canManage ? (
        <form action={addAction} className="space-y-2">
          <Label htmlFor="person-email">Add someone by email</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="person-email"
              name="email"
              type="email"
              placeholder="name@gmail.com"
              required
              className="min-w-0 flex-1 sm:max-w-xs"
            />
            <Button type="submit" isLoading={adding}>
              Approve access
            </Button>
          </div>
          <p className="text-xs text-(--muted-2)">
            They sign in with Google using this exact address and create their own private workspaces. Nothing is emailed to them, so send them the link yourself.
          </p>
          <StatusMessage state={addState} />
        </form>
      ) : (
        <p className="text-xs text-(--muted-2)">Only the owner can add or remove people.</p>
      )}
    </div>
  )
}
