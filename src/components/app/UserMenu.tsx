
import { useAccess } from "@/components/app/Access"
import * as React from "react"
import { clearBrowserCache } from "@/lib/browserCache"
import { ThemeSwitcher } from "./ThemeSwitcher"
import { useRouter } from "@/lib/router/navigation"
import {
  RiCodeSSlashLine,
  RiDatabase2Line,
  RiLogoutBoxRLine,
  RiSettings3Line,
  RiTeamLine,
  RiUserLine,
} from "@remixicon/react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu"
import { canFollow } from "@/lib/access"
import { cx, focusRing } from "@/lib/utils"

/**
 * Where this copy's source code lives. Athena is AGPL licensed: a changed copy
 * offered to users over a network must offer them its source, so a copy that
 * changes the code should point this at its own repository.
 */
export const SOURCE_CODE_URL = "https://github.com/MadushanKavisekara/athena"

export type MenuUser = { email: string; name: string | null; picture: string | null; role?: string }

const LINKS = [
  { href: "/settings/profile", label: "Profile", icon: RiUserLine },
  { href: "/settings", label: "Settings", icon: RiSettings3Line },
  { href: "/settings/people", label: "People", icon: RiTeamLine },
  { href: "/settings/integrations", label: "Integrations", icon: RiDatabase2Line },
]

/** Two letters from the name, or the first letter of the email. */
function initials(user: MenuUser) {
  const words = user.name?.trim().split(/\s+/).filter(Boolean) ?? []
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  if (words.length === 1) return words[0][0].toUpperCase()
  return user.email[0].toUpperCase()
}

function Avatar({ user, className }: { user: MenuUser; className?: string }) {
  // Google photos fail now and then (expired link, blocked third-party
  // images). Fall back to initials rather than a broken image.
  const [failed, setFailed] = React.useState(false)
  const showPhoto = user.picture && !failed

  return (
    <span
      className={cx(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--raised) text-(--fg) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]",
        className,
      )}
    >
      {showPhoto ? (
        <img
          src={user.picture!}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        initials(user)
      )}
    </span>
  )
}

export function UserMenu({ user }: { user: MenuUser }) {
  const router = useRouter()
  const access = useAccess()
  const signOut = React.useRef<HTMLFormElement>(null)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Account menu"
            title={user.email}
            className={cx(
              "rounded-full hover:opacity-90 data-[state=open]:ring-2 data-[state=open]:ring-(--ink)/20",
              focusRing,
            )}
          >
            <Avatar user={user} className="size-[30px] text-xs leading-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <div className="flex items-center gap-2.5 px-2 py-2">
            <Avatar user={user} className="size-9 text-sm leading-5" />
            <span className="min-w-0 flex-1">
              {user.name && (
                <span className="block truncate text-sm font-medium leading-5 text-(--fg)">
                  {user.name}
                </span>
              )}
              <span className="block truncate text-xs leading-4 text-(--muted-2)">{user.email}</span>
            </span>
          </div>
          <DropdownMenuSeparator />
          {LINKS.filter((link) => (link.href !== "/settings/people" || user.role === "owner") && canFollow(access, link.href) === "link").map(({ href, label, icon: Icon }) => (
            // Tremor's DropdownMenuItem omits asChild, so navigate on select.
            <DropdownMenuItem key={href} onSelect={() => router.push(href)}>
              <span className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-(--muted-2)" aria-hidden />
                {label}
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {/* The theme switch, kept to hand: changing it doesn't close the menu. */}
          <div className="flex items-center justify-between gap-3 px-2 py-1.5">
            <span className="text-sm text-(--fg-2)">Theme</span>
            <ThemeSwitcher />
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => window.open(SOURCE_CODE_URL, "_blank", "noopener")}>
            <span className="flex items-center gap-2">
              <RiCodeSSlashLine className="size-4 shrink-0 text-(--muted-2)" aria-hidden />
              Source code
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => {
            // Signing out also wipes the search data this browser kept.
            void clearBrowserCache().finally(() => signOut.current?.requestSubmit())
          }}>
            <span className="flex items-center gap-2">
              <RiLogoutBoxRLine className="size-4 shrink-0 text-(--muted-2)" aria-hidden />
              Sign out
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <form ref={signOut} action="/api/auth/logout" method="post" hidden />
    </>
  )
}
