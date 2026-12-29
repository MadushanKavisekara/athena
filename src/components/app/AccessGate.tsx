import Link from "@/lib/router/link"
import { buttonVariants } from "@/components/Button"
import { usePathname } from "@/lib/router/navigation"
import { accessPage, canFollow, canOpen } from "@/lib/access"
import type { NavGroup } from "@/app/siteConfig"
import { useAccess } from "./Access"

/**
 * Shows a short note instead of a page this person can't open, so an old
 * bookmark explains itself. The page's own data is refused on the server.
 */
export function AccessGate({ groups, previewing, children }: { groups: NavGroup[]; previewing: string | null; children: React.ReactNode }) {
  const access = useAccess()
  const pathname = usePathname()
  if (access.role === "owner") return children

  const page = accessPage(pathname)
  const first = groups[0]?.items[0]
  if (previewing && pathname.startsWith("/settings")) {
    return <Note title="Settings aren't part of the preview" body={`${previewing} sees only their own profile here, not this website's settings.`} first={first} />
  }
  if (page && !canOpen(access, pathname)) {
    return <Note title={`${page.name} isn't shared with you`} body="Ask the owner of this website if you need to see it." first={first} />
  }
  if (!page && pathname !== "/settings" && canFollow(access, pathname) === "hidden") {
    return <Note title="Only the owner can open this" body="These settings belong to the person who shared this website with you." first={first} />
  }
  return children
}

function Note({ title, body, first }: { title: string; body: string; first?: { name: string; href: string } }) {
  return (
    <section className="card mx-auto mt-10 max-w-md px-6 py-6">
      <h1 className="text-base font-medium tracking-[-0.01em] text-(--fg)">{title}</h1>
      <p className="mt-2 text-sm leading-5 text-(--fg-3)">{body}</p>
      {first && (
        <div className="mt-5">
          <Link href={first.href} className={buttonVariants({ variant: "secondary" })}>Go to {first.name}</Link>
        </div>
      )}
    </section>
  )
}
