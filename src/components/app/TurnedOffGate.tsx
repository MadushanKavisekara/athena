
import Link from "@/lib/router/link"
import { useState, useTransition } from "react"
import { usePathname, useRouter } from "@/lib/router/navigation"
import { Button, buttonVariants } from "@/components/Button"
import { turnPageBackOn } from "@/actions/sidebar"
import { turnedOffPage } from "@/lib/sidebarOrder"
import { cx } from "@/lib/utils"
import { useAccess } from "./Access"

/**
 * Shows a short note instead of a page that is turned off for this site, so an
 * old bookmark explains itself rather than opening a page missing from the
 * sidebar.
 */
export function TurnedOffGate({ workspaceId, hidden, children }: { workspaceId: string; hidden: string[]; children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const mine = useAccess().role === "owner"
  const page = turnedOffPage(pathname, hidden)
  if (!page) return children

  const turnOn = () => startTransition(async () => {
    setError(null)
    const result = await turnPageBackOn(workspaceId, page.href)
    if (!result.ok) setError(result.error)
    else router.refresh()
  })

  return <section className="card mx-auto mt-10 max-w-md px-6 py-6">
    <h1 className="text-base font-medium tracking-[-0.01em] text-(--fg)">{page.name} is turned off</h1>
    <p className="mt-2 text-sm leading-5 text-(--fg-3)">{mine
      ? "It's hidden from the sidebar for this website. Anything you saved here is kept and comes back when you turn it on."
      : "The owner of this website isn't using this page."}</p>
    {error && <p role="alert" className="mt-3 text-xs text-(--bad-text)">{error}</p>}
    <div className="mt-5 flex flex-wrap gap-2">
      {mine && <Button type="button" isLoading={pending} onClick={turnOn}>Turn it back on</Button>}
      <Link href="/" className={cx(buttonVariants({ variant: "secondary" }))}>Go to Overview</Link>
    </div>
  </section>
}
