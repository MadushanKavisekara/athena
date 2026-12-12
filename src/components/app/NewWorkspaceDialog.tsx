
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import { RiCheckLine } from "@remixicon/react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/Dialog"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { createWorkspace, type NewWorkspaceInput } from "@/actions/workspaces"
import { SOURCE_BY_ID } from "@/lib/dataSources"
import { cx } from "@/lib/utils"

/**
 * Three steps: the site, Google, then rank tracking.
 *
 * The Google step only asks whether to connect now. Choosing it sends the
 * person to Google right after the workspace is made, and they come back to
 * pick their site from a list, so nobody has to copy property ids by hand.
 * Nothing is written until the last step, so closing the dialog leaves no
 * half-made workspace behind.
 */
const STEPS = [
  { id: "site", title: "Website" },
  { id: "google", title: "Google" },
  { id: "rank", title: "Rank tracking" },
] as const

const EMPTY: NewWorkspaceInput = {
  name: "",
  domain: "",
  gscProperty: "",
  ga4PropertyId: "",
  rankProvider: "",
}

export function NewWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-lg">
        {/* State lives in the body, which Radix unmounts on close. Reopening is
            then a fresh start with no effect needed to clear the last attempt. */}
        <WizardBody onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  )
}

function WizardBody({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [step, setStep] = React.useState(0)
  const [values, setValues] = React.useState<NewWorkspaceInput>(EMPTY)
  const [connectGoogle, setConnectGoogle] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()

  const set = (patch: Partial<NewWorkspaceInput>) =>
    setValues((v) => ({ ...v, ...patch }))

  const canContinue =
    step > 0 || (values.name.trim() !== "" && values.domain.trim() !== "")
  const isLast = step === STEPS.length - 1

  function next() {
    setError(null)
    if (!isLast) {
      setStep((s) => s + 1)
      return
    }
    start(async () => {
      const result = await createWorkspace(values)
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (connectGoogle && result.workspaceId) {
        // A full page visit: Google's sign-in can't open inside the app.
        window.location.assign(`/api/auth/google/start?workspaceId=${encodeURIComponent(result.workspaceId)}`)
        return
      }
      onOpenChange(false)
      router.push("/")
      router.refresh()
    })
  }

  return (
    <>
        <div className="border-b border-(--line) px-6 py-4 dark:border-(--line)">
          <DialogTitle>Add a website</DialogTitle>
          <DialogDescription className="mt-1">
            Each website gets its own private workspace and data.
          </DialogDescription>
          <StepDots current={step} />
        </div>

        <div className="space-y-5 px-6 py-5">
          {step === 0 && <SiteStep values={values} set={set} />}
          {step === 1 && <GoogleStep connect={connectGoogle} setConnect={setConnectGoogle} />}
          {step === 2 && <RankStep values={values} set={set} />}

          {error && (
            <p className="text-sm text-(--bad-text) dark:text-(--bad-text)">{error}</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-(--line) px-6 py-4 dark:border-(--line)">
          <div>
            {step > 0 && (
              <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
                Back
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={next} disabled={!canContinue} isLoading={pending}>
              {isLast ? (connectGoogle ? "Create and connect Google" : "Create workspace") : "Continue"}
            </Button>
          </div>
        </div>
    </>
  )
}

function StepDots({ current }: { current: number }) {
  return (
    <ol className="mt-4 flex items-center gap-2">
      {STEPS.map((s, i) => (
        <li key={s.id} className="flex items-center gap-2">
          <span
            className={cx(
              "flex size-5 items-center justify-center rounded-full text-[10px] font-medium",
              i < current && "bg-blue-500 text-(--fg)",
              i === current &&
                "bg-(--raised) text-white dark:bg-(--raised) dark:text-(--fg)",
              i > current &&
                "bg-(--raised) text-(--fg-3) dark:bg-(--raised) dark:text-(--fg-3)",
            )}
          >
            {i < current ? <RiCheckLine className="size-3" aria-hidden /> : i + 1}
          </span>
          <span
            className={cx(
              "text-xs",
              i === current
                ? "font-medium text-(--fg) dark:text-(--fg)"
                : "text-(--fg-3) dark:text-(--fg-3)",
            )}
          >
            {s.title}
          </span>
          {i < STEPS.length - 1 && (
            <span
              className="h-px w-4 bg-(--raised) dark:bg-(--raised)"
              aria-hidden
            />
          )}
        </li>
      ))}
    </ol>
  )
}

type StepProps = {
  values: NewWorkspaceInput
  set: (patch: Partial<NewWorkspaceInput>) => void
}

function SiteStep({ values, set }: StepProps) {
  return (
    <>
      <div>
        <Label htmlFor="ws-name">Name</Label>
        <Input
          id="ws-name"
          value={values.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="Acme Marketing"
          className="mt-1.5"
          autoFocus
        />
      </div>

      <div>
        <Label htmlFor="ws-domain">Domain</Label>
        <Input
          id="ws-domain"
          value={values.domain}
          onChange={(e) => set({ domain: e.target.value })}
          placeholder="acme.com"
          className="mt-1.5"
        />
        <p className="mt-1.5 text-xs text-(--muted-2) dark:text-(--fg-3)">
          Paste the full URL if that is easier. The protocol and trailing slash
          are stripped.
        </p>
      </div>

    </>
  )
}

function GoogleStep({ connect, setConnect }: { connect: boolean; setConnect: (value: boolean) => void }) {
  const choices = [
    {
      value: true,
      title: "Connect Google now (recommended)",
      body: "After the last step, sign in to Google and pick your site from a list. Athena collects up to 16 months of Search Console history, usually within the hour.",
    },
    {
      value: false,
      title: "Skip for now",
      body: SOURCE_BY_ID.gsc.skipConsequence,
    },
  ]
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm text-(--fg-3) dark:text-(--fg-3)">
        Search Console gives Athena your clicks, impressions, searches and rankings. Athena only reads it and never
        changes anything.
      </legend>
      {choices.map((choice) => (
        <label
          key={String(choice.value)}
          className={cx(
            "flex cursor-pointer gap-3 rounded-md border p-3",
            connect === choice.value
              ? "border-(--line) dark:border-(--line)"
              : "border-(--line) dark:border-(--line)",
          )}
        >
          <input
            type="radio"
            name="connect-google"
            checked={connect === choice.value}
            onChange={() => setConnect(choice.value)}
            className="mt-1"
          />
          <span>
            <span className="block text-sm font-medium text-(--fg) dark:text-(--fg)">{choice.title}</span>
            <span className="mt-0.5 block text-xs text-(--muted-2) dark:text-(--fg-3)">{choice.body}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

function RankStep({ values, set }: StepProps) {
  const rank = SOURCE_BY_ID.rank

  return (
    <>
      <p className="text-sm text-(--fg-3) dark:text-(--fg-3)">
        {rank.modeNote}
      </p>

      <div>
        <Label htmlFor="ws-rank">Where do your exports come from?</Label>
        <SelectNative
          id="ws-rank"
          value={values.rankProvider}
          onChange={(e) => set({ rankProvider: e.target.value })}
          className="mt-1.5"
        >
          {rank.fields[0].options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </SelectNative>
      </div>

      <p className="rounded-md bg-(--raised) px-3 py-2 text-xs leading-relaxed text-(--fg-3) dark:bg-(--raised) dark:text-(--fg-3)">
        Anything you skip can be added later in Settings, Integrations.
        Nothing here is one-way.
      </p>
      <div className="rounded-md border border-(--line) p-3 dark:border-(--line)">
        <p className="text-sm font-medium">{SOURCE_BY_ID.dataforseo.name}</p>
        <p className="mt-1 text-xs text-(--muted-2) dark:text-(--fg-3)">{SOURCE_BY_ID.dataforseo.modeNote}</p>
      </div>
    </>
  )
}
