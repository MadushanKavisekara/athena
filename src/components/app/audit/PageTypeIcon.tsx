import {
  RiArticleLine,
  RiBriefcase4Line,
  RiFileList3Line,
  RiFolderImageLine,
  RiHome5Line,
  RiLayoutTopLine,
  RiScales3Line,
  RiSettings3Line,
  RiUserLine,
} from "@remixicon/react"

const ICONS = {
  Home: RiHome5Line,
  Service: RiBriefcase4Line,
  Landing: RiLayoutTopLine,
  Hire: RiUserLine,
  Index: RiFileList3Line,
  Blog: RiArticleLine,
  "Case study": RiFolderImageLine,
  Legal: RiScales3Line,
  Site: RiSettings3Line,
} as const

export function PageTypeIcon({ type, large }: { type: string; large?: boolean }) {
  const Icon = ICONS[type as keyof typeof ICONS] ?? RiLayoutTopLine
  return (
    <span
      aria-hidden
      className={
        large
          ? "flex size-10 shrink-0 items-center justify-center rounded-lg border border-(--raised) bg-(--sunken) text-(--fg-3)"
          : "flex size-8 shrink-0 items-center justify-center rounded-lg border border-(--raised) bg-(--sunken) text-(--fg-3)"
      }
    >
      <Icon className={large ? "size-5" : "size-4"} />
    </span>
  )
}
