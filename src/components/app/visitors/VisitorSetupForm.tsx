import * as React from "react"
import { loadVisitorSetup, saveVisitorSetup, type EventChoice, type VisitorSetup } from "@/actions/visitors"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { StatusMessage, type Status } from "@/components/app/StatusMessage"
import { GOAL_KINDS, GOALS, type GoalKind } from "@/lib/visitors/goals"
import type { VisitorSettings } from "@/lib/visitors/types"

type Goal = NonNullable<VisitorSettings["goal"]>

/** What to count on this website. Pages appear only for what is chosen here. */
export function VisitorSetupForm({ workspaceId }: { workspaceId: string }) {
  const [setup, setSetup] = React.useState<VisitorSetup | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  React.useEffect(() => {
    let gone = false
    loadVisitorSetup(workspaceId).then(
      (result) => { if (!gone) { if (result.ok) setSetup(result); else setError(result.error) } },
      () => { if (!gone) setError("Couldn't load what this website sends. Reload the page to try again.") },
    )
    return () => { gone = true }
  }, [workspaceId])

  return (
    <section className="space-y-4 border-t border-(--line) pt-5">
      <div>
        <h3 className="text-sm font-semibold text-(--fg)">What to count</h3>
        <p className="mt-0.5 text-xs text-(--muted-2)">It depends on the business, so choose only what fits this website. Pages you don&apos;t need stay out of the menu.</p>
      </div>
      {error ? <StatusMessage state={{ ok: false, error }} /> : setup ? <Fields workspaceId={workspaceId} setup={setup} /> : <p className="text-sm text-(--muted-2)">Loading what this website sends…</p>}
    </section>
  )
}

const words = (event: string) => {
  const text = event.replace(/[_-]+/g, " ").replace(/\b(clicked|click|sent|submitted)\b/gi, "").replace(/\s+/g, " ").trim() || event
  return (text.charAt(0).toUpperCase() + text.slice(1)).replace(/^Whatsapp$/, "WhatsApp")
}
const find = (names: string[], ...patterns: RegExp[]) => patterns.map((p) => names.find((name) => p.test(name))).find(Boolean) ?? null

/** Once someone picks an event, match its details by name. They can change any of them. */
function detailsOf(event: EventChoice, now: Goal | null, kind: GoalKind): Goal {
  const p = event.properties
  return {
    kind, event: event.name, itemLabel: now?.itemLabel ?? "Item", currency: now?.currency ?? "USD", adminUrl: now?.adminUrl ?? null,
    ref: find(p, /^ref(erence)?$/i, /_(ref|id)$/i),
    item: find(p, /_(title|name)$/i, /^(item|plan|product|service|title)$/i),
    date: find(p, /(^|_)date$/i),
    guests: find(p, /^(guests|people|seats|quantity|items)$/i),
    value: find(p, /^(value|total|amount|price|revenue)$/i),
  }
}

/** Only the timezone and address are filled in. What counts is the person's choice. */
function starting({ settings, saved, domain }: VisitorSetup): VisitorSettings {
  if (saved) return settings
  const bare = domain.replace(/^www\./, "")
  return { ...settings, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", hosts: [bare, `www.${bare}`] }
}

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <div className="mt-1.5">{children(id)}</div>
      {hint && <p className="mt-1.5 text-xs text-(--muted-2)">{hint}</p>}
    </div>
  )
}

function Fields({ workspaceId, setup }: { workspaceId: string; setup: VisitorSetup }) {
  const [form, setForm] = React.useState(() => starting(setup))
  const [kind, setKind] = React.useState<GoalKind | null>(setup.settings.goal?.kind ?? null)
  const [hosts, setHosts] = React.useState(form.hosts.join(", "))
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, start] = React.useTransition()
  const set = (patch: Partial<VisitorSettings>) => { setStatus(null); setForm((now) => ({ ...now, ...patch })) }
  const { action, goal, contacts } = form
  const propertiesOf = (event?: string) => setup.events.find((e) => e.name === event)?.properties ?? []
  const timezones = React.useMemo(() => [...new Set(["UTC", form.timezone, ...Intl.supportedValuesOf("timeZone")])], [form.timezone])

  const eventOptions = (current?: string) => [...new Set([...(current ? [current] : []), ...setup.events.map((e) => e.name)])].map((name) => <option key={name} value={name}>{name}</option>)
  const propertySelect = (id: string, event: string, value: string | null, change: (value: string | null) => void) => (
    <SelectNative id={id} value={value ?? ""} onChange={(e) => change(e.target.value || null)}>
      <option value="">Not sent</option>
      {[...new Set([...(value ? [value] : []), ...propertiesOf(event)])].map((name) => <option key={name} value={name}>{name}</option>)}
    </SelectNative>
  )

  const save = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const blank = (value: string | null) => value?.trim() || null
      setStatus(await saveVisitorSetup(workspaceId, {
        ...form,
        hosts: hosts.split(/[\s,]+/).filter(Boolean),
        goalPage: blank(form.goalPage),
        goal: goal && { ...goal, currency: goal.currency.toUpperCase(), adminUrl: blank(goal.adminUrl) },
      }))
    })
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Timezone" hint="Days and hours are counted in it.">
          {(id) => <SelectNative id={id} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>{timezones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</SelectNative>}
        </Field>
        <Field label="Leave out one country" hint="Useful when your own team visits a lot.">
          {(id) => <SelectNative id={id} value={form.hiddenCountry ?? ""} onChange={(e) => set({ hiddenCountry: e.target.value || null })}><option value="">Count every country</option>{setup.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</SelectNative>}
        </Field>
        <Field label="Website addresses" hint="Test copies on other addresses are ignored. Leave empty to count all.">
          {(id) => <Input id={id} value={hosts} onChange={(e) => { setStatus(null); setHosts(e.target.value) }} placeholder="example.com, www.example.com" />}
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What should people do here?" hint={kind ? `Adds a ${GOALS[kind].page} page.` : "Nothing is counted until you choose."}>
          {(id) => (
            <SelectNative id={id} value={kind ?? ""} onChange={(e) => {
              const next = (e.target.value || null) as GoalKind | null
              setKind(next)
              set({ goal: next && goal ? { ...goal, kind: next } : null })
            }}>
              <option value="">Nothing to count yet</option>
              {GOAL_KINDS.map((k) => <option key={k} value={k}>{GOALS[k].choice}</option>)}
            </SelectNative>
          )}
        </Field>
        {kind && (
          <Field label={`Event sent for each ${GOALS[kind].one}`} hint={setup.events.length ? undefined : "This website hasn't sent any events of its own to PostHog yet."}>
            {(id) => <SelectNative id={id} required value={goal?.event ?? ""} onChange={(e) => {
              const event = setup.events.find((x) => x.name === e.target.value)
              set({ goal: event ? detailsOf(event, goal, kind) : null })
            }}><option value="">Choose an event</option>{eventOptions(goal?.event)}</SelectNative>}
          </Field>
        )}
      </div>
      {goal && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="What people choose">{(id) => <Input id={id} value={goal.itemLabel} maxLength={30} required placeholder="Product" onChange={(e) => set({ goal: { ...goal, itemLabel: e.target.value } })} />}</Field>
          <Field label="Currency">{(id) => <Input id={id} value={goal.currency} maxLength={3} required placeholder="USD" onChange={(e) => set({ goal: { ...goal, currency: e.target.value } })} />}</Field>
          {([["ref", "Reference"], ["item", "Name of the choice"], ["date", "Date it's for"], ["guests", GOALS[goal.kind].count], ["value", "Total price"]] as const).map(([key, label]) =>
            <Field key={key} label={label}>{(id) => propertySelect(id, goal.event, goal[key], (value) => set({ goal: { ...goal, [key]: value } }))}</Field>)}
          <Field label="Where contact details are" hint="Linked from each one. Athena never asks for names.">{(id) => <Input id={id} type="url" value={goal.adminUrl ?? ""} placeholder="https://example.com/admin" onChange={(e) => set({ goal: { ...goal, adminUrl: e.target.value } })} />}</Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Button that leads there" hint={action ? "Adds the Journeys page." : "Choosing one adds the Journeys page."}>
          {(id) => <SelectNative id={id} value={action?.event ?? ""} onChange={(e) => { const name = e.target.value; set({ action: name ? { event: name, property: find(propertiesOf(name), /button|location/i), label: words(name) } : null }) }}><option value="">None</option>{eventOptions(action?.event)}</SelectNative>}
        </Field>
        <Field label="Page it leads to" hint="Such as the checkout or booking form, if there is one.">
          {(id) => <Input id={id} value={form.goalPage ?? ""} onChange={(e) => set({ goalPage: e.target.value })} placeholder="/checkout" />}
        </Field>
        {action && <Field label="What the button says">{(id) => <Input id={id} value={action.label} maxLength={40} required onChange={(e) => set({ action: { ...action, label: e.target.value } })} />}</Field>}
        {action && <Field label="Which button it was">{(id) => propertySelect(id, action.event, action.property, (property) => set({ action: { ...action, property } }))}</Field>}
      </div>

      {setup.events.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium text-(--fg)">Other ways people get in touch</legend>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {setup.events.filter((e) => e.name !== action?.event && e.name !== goal?.event).map((event) => {
              const at = contacts.findIndex((c) => c.event === event.name)
              return (
                <li key={event.name} className="flex min-h-9 items-center gap-2.5 text-sm text-(--fg-2)">
                  <input
                    type="checkbox" id={`contact-${event.name}`} checked={at >= 0} disabled={at < 0 && contacts.length >= 6}
                    className="size-4 shrink-0 rounded border-(--line-strong) bg-(--panel) text-(--accent)"
                    onChange={(e) => set({ contacts: e.target.checked ? [...contacts, { event: event.name, label: words(event.name) }] : contacts.filter((c) => c.event !== event.name) })}
                  />
                  {at >= 0
                    ? <Input value={contacts[at].label} maxLength={40} required aria-label={`Name for ${event.name}`} onChange={(e) => set({ contacts: contacts.map((c, i) => (i === at ? { ...c, label: e.target.value } : c)) })} />
                    : <label htmlFor={`contact-${event.name}`} className="truncate">{event.name}</label>}
                </li>
              )
            })}
          </ul>
        </fieldset>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>Save</Button>
        <StatusMessage state={status} />
      </div>
    </form>
  )
}
