import { useState, useTransition } from "react"
import { Button } from "@/components/Button"
import { Textarea } from "@/components/Textarea"
import { createShareLink, turnOffShareLink } from "@/actions/workspaces"
import { checkIndexNowKey, createIndexNowKey, submitIndexNow } from "@/actions/indexnow"
import { StatusMessage, type Status } from "./StatusMessage"

/** The read-only share link: turn on, copy, make a new one, turn off. */
export function ShareLinkSettings({
  workspaceId,
  origin,
  token,
}: {
  workspaceId: string
  origin: string
  token: string | null
}) {
  const [status, setStatus] = useState<Status>(null)
  const [copied, setCopied] = useState(false)
  const [pending, start] = useTransition()
  const url = token ? `${origin}/share/${token}` : null

  const run = (task: () => Promise<Status>) =>
    start(async () => {
      setCopied(false)
      setStatus(await task())
    })

  if (!url) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-lg text-[13px] text-(--muted)">
          Off. Turn it on to get a private address you can send to a teammate,
          your boss or anyone else. It opens this website&apos;s Overview,
          read-only, with no sign-in.
        </p>
        <Button isLoading={pending} onClick={() => run(() => createShareLink(workspaceId))}>
          Turn on share link
        </Button>
        <StatusMessage state={status} />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={url}
          aria-label="Share link"
          onFocus={(event) => event.currentTarget.select()}
          className="min-w-0 flex-1 rounded-[9px] px-3 py-2 font-mono text-[12.5px] text-(--fg)"
        />
        <Button
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(url)
            setCopied(true)
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
        <Button variant="secondary" asChild>
          <a href={url} target="_blank" rel="noreferrer">Open</a>
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" isLoading={pending} onClick={() => run(() => createShareLink(workspaceId))}>
          Make a new link
        </Button>
        <Button variant="secondary" isLoading={pending} onClick={() => run(() => turnOffShareLink(workspaceId))}>
          Turn off
        </Button>
        <StatusMessage state={status} />
      </div>
      <p className="text-xs text-(--muted-2)">
        Anyone with the link can see this website&apos;s numbers, nothing else. Making a new link
        or turning it off stops the old one working at once.
      </p>
    </div>
  )
}

/** IndexNow: create the key, check the key file, send pages. */
export function IndexNowSettings({
  workspaceId,
  domain,
  indexNowKey,
}: {
  workspaceId: string
  domain: string
  indexNowKey: string | null
}) {
  const [status, setStatus] = useState<Status>(null)
  const [urls, setUrls] = useState("")
  const [pending, start] = useTransition()
  const run = (task: () => Promise<Status>) => start(async () => setStatus(await task()))

  if (!indexNowKey) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-lg text-[13px] text-(--muted)">
          Tell Bing and other search engines about new or updated pages
          straight away. It starts with a key that proves the site is yours.
        </p>
        <Button isLoading={pending} onClick={() => run(() => createIndexNowKey(workspaceId))}>
          Create key
        </Button>
        <StatusMessage state={status} />
      </div>
    )
  }

  const fileUrl = `https://${domain}/${indexNowKey}.txt`
  return (
    <div className="space-y-4">
      <ol className="space-y-2 text-[13px] text-(--fg-2)">
        <li>
          <span className="text-(--muted)">1.</span> Add a file to your site at{" "}
          <span className="font-mono text-[12.5px] text-(--fg)">{fileUrl}</span>
        </li>
        <li>
          <span className="text-(--muted)">2.</span> Put only this key in it:{" "}
          <span className="select-all font-mono text-[12.5px] text-(--accent)">{indexNowKey}</span>
        </li>
        <li>
          <span className="text-(--muted)">3.</span> Check it, then paste the pages you published or changed.
        </li>
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" isLoading={pending} onClick={() => run(() => checkIndexNowKey(workspaceId))}>
          Check key file
        </Button>
        <Button variant="secondary" isLoading={pending} onClick={() => run(() => createIndexNowKey(workspaceId))}>
          Make a new key
        </Button>
      </div>
      <div>
        <Textarea
          value={urls}
          onChange={(event) => setUrls(event.target.value)}
          rows={4}
          placeholder={`https://${domain}/blog/new-post\nhttps://${domain}/pricing`}
          aria-label="Pages to send, one per line"
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button
            isLoading={pending}
            disabled={!urls.trim()}
            onClick={() =>
              run(async () => {
                const result = await submitIndexNow(workspaceId, urls)
                if (result.ok) setUrls("")
                return result
              })
            }
          >
            Send pages
          </Button>
          <StatusMessage state={status} />
        </div>
      </div>
    </div>
  )
}
