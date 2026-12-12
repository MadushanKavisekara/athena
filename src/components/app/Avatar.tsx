
import * as React from "react"
import { initials } from "@/lib/auth/avatar"
import { cx } from "@/lib/utils"

/**
 * A round profile photo, or the person's initials when there is no photo or
 * it fails to load (a Google photo address can go stale between sign-ins).
 */
export function Avatar({
  src,
  name,
  email,
  size = 32,
  className,
}: {
  src: string | null
  name: string | null
  email: string
  size?: number
  className?: string
}) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const showImage = src && failedSrc !== src

  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--raised) font-medium text-(--fg-2) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_8%,transparent)]",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)) }}
      aria-hidden
    >
      {showImage ? (
        // A plain img: the photo is either our own small upload or Google's
        // already-sized one, so the image optimizer adds nothing.
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        initials(name, email)
      )}
    </span>
  )
}
