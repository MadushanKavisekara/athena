import * as React from "react"
import { RiCloseLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/Dialog"
import { Input } from "@/components/Input"
import { changeMember, inviteMember, removeMemberAccess, startPreview } from "@/actions/access"
import type { NavGroup } from "@/app/siteConfig"
import type { AccessLevel } from "@/lib/access"
import { useRouter } from "@/lib/router/navigation"
import { cx, focusRing } from "@/lib/utils"
import { Avatar } from "./Avatar"
import { NAV_ICONS } from "./navIconMap"
import { Panel } from "./Panel"
import { StatusMessage, type Status } from "./StatusMessage"
import { Toggle } from "./Toggle"

export type Member = {
  email: string
  name: string | null
  level: AccessLevel
  /** Null means every page. */
  pages: string[] | null
  /** "Last opened 26 Dec" or "Invited 27 Dec" */
  seen: string
  /** They haven't opened it yet. */
  waiting: boolean
}

type Draft = {
  /** The person being changed, or null for a new invite. */
  member: string | null
  email: string
  level: AccessLevel
  every: boolean
  pages: string[]
}

type Props = {
  workspaceId: string
  workspaceName: string
  /** The address to send people. */
  link: string
  owner: { name: string | null; email: string; avatarSrc: string | null }
  members: Member[]
  /** The pages this website uses, as they appear in its menu. */
  groups: NavGroup[]
}

/** Pages where someone who can edit can also spend the owner's DataForSEO balance. */
const PAID_PAGES = ["/research", "/ai-search", "/keywords"]

/** Keeps a half-made change while the owner looks at the preview. */
const DRAFT_KEY = "athena_access_draft"

const levelText = (level: AccessLevel) => (level === "edit" ? "Can edit" : "Can view")

function pagesText(member: Member, groups: NavGroup[]) {
  if (!member.pages) return "Every page"
  const names = groups.flatMap((group) => group.items).filter((item) => member.pages!.includes(item.href)).map((item) => item.name)
  if (names.length === 0) return "No pages in use"
  return names.length <= 2 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`
}

/** Who can open this website, with a window to invite someone or change what they see. */
export function PeopleAccess(props: Props) {
  const { workspaceId, workspaceName, owner, members, groups } = props
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [status, setStatus] = React.useState<Status>(null)
  const everyPage = groups.flatMap((group) => group.items.map((item) => item.href))

  // Coming back from a preview reopens the window where it was left.
  React.useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as { workspaceId: string; draft: Draft } | null
      sessionStorage.removeItem(DRAFT_KEY)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved?.workspaceId === workspaceId) setDraft(saved.draft)
    } catch { /* Nothing to restore. */ }
  }, [workspaceId])

  const change = (member: Member) => {
    setStatus(null)
    setDraft({ member: member.email, email: member.email, level: member.level, every: member.pages === null, pages: member.pages ?? everyPage })
  }
  const waiting = members.filter((member) => member.waiting).length
  const opened = members.length - waiting

  return (
    <>
      <Panel
        title="People"
        description={`Invite people to ${workspaceName} and choose what each of them can see.`}
        actions={
          <Button onClick={() => { setStatus(null); setDraft({ member: null, email: "", level: "view", every: true, pages: everyPage }) }}>
            Invite someone
          </Button>
        }
        footer={members.length === 0
          ? "Only you can open this website."
          : opened === 0
            ? `${waiting} ${waiting === 1 ? "person" : "people"} invited, waiting to sign in`
            : `${opened} ${opened === 1 ? "person" : "people"} with access${waiting ? `, ${waiting} waiting to sign in` : ""}`}
      >
        <ul className="divide-y divide-(--line)">
          <Row
            avatar={<Avatar src={owner.avatarSrc} name={owner.name} email={owner.email} />}
            name={<>{owner.name ?? owner.email} <span className="text-xs text-(--muted-2)">(you)</span></>}
            detail={owner.name ? owner.email : null}
            access="Owner"
            pages="Every page and Settings"
          />
          {members.map((member) => (
            <Row
              key={member.email}
              avatar={<Avatar src={null} name={member.name} email={member.email} />}
              name={<>
                {member.name ?? member.email}
                {member.waiting && <span className="ml-1.5 inline-block rounded-full bg-(--warn)/[0.12] px-[7px] align-[1px] text-[11px] leading-[17px] font-medium text-(--warn-text)">Invited</span>}
              </>}
              detail={member.name ? `${member.email} · ${member.seen}` : member.seen}
              access={levelText(member.level)}
              pages={pagesText(member, groups)}
              action={<Button variant="secondary" aria-label={`Change access for ${member.name ?? member.email}`} onClick={() => change(member)}>Change</Button>}
            />
          ))}
        </ul>
        <StatusMessage state={status} className="mt-3" />
      </Panel>
      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        {draft && (
          <AccessWindow
            key={draft.member ?? "new"}
            {...props}
            initial={draft}
            member={members.find((member) => member.email === draft.member) ?? null}
            onDone={(done) => { setDraft(null); setStatus(done) }}
          />
        )}
      </Dialog>
    </>
  )
}

function Row({ avatar, name, detail, access, pages, action }: {
  avatar: React.ReactNode
  name: React.ReactNode
  detail: string | null
  access: string
  pages: string
  action?: React.ReactNode
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0 sm:flex-nowrap">
      {avatar}
      <div className="min-w-0 flex-[1_1_calc(100%-44px)] sm:flex-1">
        <p className="truncate text-sm leading-5 text-(--fg)">{name}</p>
        {detail && <p className="truncate text-xs leading-4 text-(--muted)">{detail}</p>}
      </div>
      <div className="min-w-0 flex-1 pl-11 sm:w-[210px] sm:flex-none sm:pl-0">
        <p className="truncate text-sm leading-5 text-(--fg-2)">{access}</p>
        <p className="truncate text-xs leading-4 text-(--muted)" title={pages}>{pages}</p>
      </div>
      <div className="flex shrink-0 justify-end sm:w-[78px]">{action}</div>
    </li>
  )
}

function AccessWindow({ workspaceId, workspaceName, link, groups, initial, member, onDone }: Props & {
  initial: Draft
  member: Member | null
  onDone: (status: Status) => void
}) {
  const router = useRouter()
  const [draft, setDraft] = React.useState(initial)
  const [view, setView] = React.useState<"form" | "link" | "remove">("form")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()
  const [copied, setCopied] = React.useState(false)
  const set = (patch: Partial<Draft>) => { setError(null); setDraft((before) => ({ ...before, ...patch })) }

  const isNew = initial.member === null
  const label = member?.name ?? (draft.email.trim() || "your new invite")
  const access = { level: draft.level, pages: draft.every ? null : draft.pages }
  const spends = draft.level === "edit" && (draft.every || PAID_PAGES.some((page) => draft.pages.includes(page)))

  const save = () => start(async () => {
    const result = isNew
      ? await inviteMember(workspaceId, draft.email, access)
      : await changeMember(workspaceId, draft.email, access)
    if (!result.ok) setError(result.error)
    else if (isNew) setView("link")
    else onDone(result)
  })
  const remove = () => start(async () => onDone(await removeMemberAccess(workspaceId, draft.email)))
  const preview = () => start(async () => {
    const result = await startPreview(workspaceId, label, access)
    if (!result.ok) { setError(result.error); return }
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ workspaceId, draft })) } catch { /* The window just won't reopen. */ }
    router.push(result.href ?? "/")
  })
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setError("Couldn't copy. Select the link and copy it yourself.")
    }
  }

  const head = (title: string, description: string) => (
    <div className="flex items-start gap-3 px-4 pt-4 sm:px-5 sm:pt-[18px]">
      {view === "form" && member && <Avatar src={null} name={member.name} email={member.email} />}
      <div className="min-w-0">
        <DialogTitle className="truncate text-base leading-[22px] font-semibold text-(--fg)">{title}</DialogTitle>
        <DialogDescription className="mt-0.5 text-[13px] leading-[18px] break-words text-(--muted) dark:text-(--muted)">{description}</DialogDescription>
      </div>
      <DialogClose asChild>
        <button type="button" aria-label="Close" className={cx("-mt-[3px] -mr-1.5 ml-auto flex size-7 shrink-0 items-center justify-center rounded-lg text-(--muted) hover:bg-(--ink)/[0.06] hover:text-(--fg)", focusRing)}>
          <RiCloseLine className="size-[18px]" aria-hidden />
        </button>
      </DialogClose>
    </div>
  )
  const problem = error && <p role="alert" className="text-[12.5px] leading-[17px] text-(--bad-text)">{error}</p>
  const foot = "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-(--line) px-4 py-3 sm:px-5"

  return (
    <DialogContent className="flex max-h-[min(800px,calc(100dvh-24px))] w-[calc(100vw-24px)] max-w-[560px] flex-col overflow-hidden p-0">
      {view === "link" ? (
        <>
          {head("Send them the link", "Athena doesn't send emails, so pass this on yourself.")}
          <div className="space-y-2.5 px-4 py-4 sm:px-5">
            <div className="flex gap-2">
              <Input readOnly value={link} aria-label="Link to send" onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 font-mono" />
              <Button onClick={copy}>{copied ? "Copied" : "Copy link"}</Button>
            </div>
            <p className="text-[12.5px] leading-[17px] text-(--muted)">
              They need to sign in with Google as <span className="break-all text-(--fg)">{draft.email.trim().toLowerCase()}</span>. The link gives nobody else access.
              If they already use Athena, {workspaceName} is in the menu at the top left.
            </p>
            {problem}
          </div>
          <div className={foot}><Button variant="secondary" onClick={() => onDone(null)}>Done</Button></div>
        </>
      ) : view === "remove" ? (
        <>
          {head(member?.waiting ? "Cancel this invite?" : `Remove ${label}?`, member?.waiting
            ? `${draft.email} won't be able to open ${workspaceName}.`
            : `They lose access to ${workspaceName} straight away. Anything they added stays.`)}
          <div className={cx(foot, "mt-5")}>
            <Button variant="secondary" disabled={pending} onClick={() => setView("form")}>{member?.waiting ? "Keep invite" : "Keep access"}</Button>
            <Button variant="secondary" isLoading={pending} onClick={remove}><span className="text-(--bad-text)">{member?.waiting ? "Cancel invite" : "Remove access"}</span></Button>
          </div>
        </>
      ) : (
        <form className="flex min-h-0 flex-col" noValidate onSubmit={(event) => { event.preventDefault(); save() }}>
          {isNew
            ? head(`Invite someone to ${workspaceName}`, "They won't see your other websites.")
            : head(member?.name ?? draft.email, member?.name ? draft.email : member?.seen ?? "")}
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-4 pt-4 pb-5 sm:px-5 sm:pt-[18px]">
            {isNew && (
              <div>
                <label htmlFor="invite-email" className="mb-2 block text-[13px] leading-[18px] font-medium text-(--fg)">Their Google email</label>
                <Input id="invite-email" type="email" autoComplete="off" placeholder="name@gmail.com" value={draft.email} onChange={(event) => set({ email: event.target.value })} />
              </div>
            )}
            <div>
              <Choices
                label="What they can do"
                name="level"
                value={draft.level}
                onChange={(level) => set({ level })}
                options={[
                  { value: "view", title: "Can view", hint: "Look at the numbers and change dates." },
                  { value: "edit", title: "Can edit", hint: "Also add keywords, move blogs and run audits." },
                ]}
              />
              {spends && <p className="mt-2 text-[12.5px] leading-[17px] text-(--muted)">Paid checks and research they run are charged to your DataForSEO balance.</p>}
            </div>
            <div>
              <Choices
                label="What they can see"
                name="pages"
                value={draft.every ? "every" : "some"}
                onChange={(value) => set({ every: value === "every" })}
                options={[
                  { value: "every", title: "Every page", hint: "Including pages added later." },
                  { value: "some", title: "Only some pages", hint: "The rest won't show in their sidebar." },
                ]}
              />
              {!draft.every && (
                <>
                  <PageSwitches groups={groups} level={draft.level} pages={draft.pages} onChange={(pages) => set({ pages })} />
                  <p className="text-[12.5px] leading-[17px] text-(--muted)">Overview only shows numbers from the pages you turn on.</p>
                </>
              )}
            </div>
            <p className="text-[12.5px] leading-[17px] text-(--muted)">Only you can open this website&apos;s settings, connections and people.</p>
          </div>
          {problem && <div className="shrink-0 px-4 pb-3 sm:px-5">{problem}</div>}
          <div className={foot}>
            {!isNew && (
              <Button type="button" variant="secondary" className="mr-auto" disabled={pending} onClick={() => setView("remove")}>
                <span className="text-(--bad-text)">{member?.waiting ? "Cancel invite" : "Remove access"}</span>
              </Button>
            )}
            <Button type="button" variant="secondary" disabled={pending} onClick={preview}>Preview</Button>
            <Button type="submit" isLoading={pending}>{isNew ? "Create invite" : "Save"}</Button>
          </div>
        </form>
      )}
    </DialogContent>
  )
}

function Choices<T extends string>({ label, name, value, onChange, options }: {
  label: string
  name: string
  value: T
  onChange: (value: T) => void
  options: { value: T; title: string; hint: string }[]
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] leading-[18px] font-medium text-(--fg)">{label}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              "flex cursor-pointer gap-2.5 rounded-[11px] px-3 py-[11px] outline-blue-500 has-focus-visible:outline-2 has-focus-visible:outline-offset-1",
              option.value === value
                ? "bg-(--sel-bg) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]"
                : "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_8%,transparent)] hover:bg-(--ink)/[0.025]",
            )}
          >
            <input type="radio" name={name} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} className="sr-only" />
            <span
              aria-hidden
              className={cx(
                "mt-px size-4 shrink-0 rounded-full",
                option.value === value
                  ? "bg-(--on-accent) shadow-[inset_0_0_0_5px_var(--accent)]"
                  : "shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--ink)_28%,transparent)]",
              )}
            />
            <span>
              <span className="block text-sm leading-[18px] font-medium text-(--fg)">{option.title}</span>
              <span className="mt-0.5 block text-[12.5px] leading-[17px] text-(--muted)">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** One switch per page, grouped as in the menu. */
function PageSwitches({ groups, level, pages, onChange }: {
  groups: NavGroup[]
  level: AccessLevel
  pages: string[]
  onChange: (pages: string[]) => void
}) {
  return (
    <div className="mt-3.5 gap-x-7 sm:columns-2">
      {groups.map((group) => (
        <div key={group.id} role="group" aria-label={group.section} className="break-inside-avoid pb-3.5">
          <p className="pb-1 text-xs leading-4 font-medium text-(--muted)">{group.section}</p>
          {group.items.map((item) => {
            const on = pages.includes(item.href)
            const Icon = NAV_ICONS[item.href as keyof typeof NAV_ICONS]
            const name = item.href !== "/research" ? item.name : level === "view" ? "Saved research" : "All research tools"
            const toggle = () => onChange(on ? pages.filter((page) => page !== item.href) : [...pages, item.href])
            return (
              <div key={item.href} className="flex min-h-[30px] items-center gap-[9px]">
                <Icon className="size-4 shrink-0 text-(--muted)" aria-hidden />
                {/* The name works as part of the switch; the switch itself is what keyboards reach. */}
                <span onClick={toggle} className={cx("min-w-0 flex-1 cursor-pointer text-sm leading-[18px]", on ? "text-(--fg-2)" : "text-(--muted)")}>{name}</span>
                <Toggle label={name} on={on} onChange={toggle} />
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
