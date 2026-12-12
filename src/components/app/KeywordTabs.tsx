
import { usePathname } from "@/lib/router/navigation"
import { SegmentedLinks } from "./Segmented"

const TABS = [
  { id: "/keywords", label: "Targets", href: "/keywords" },
  { id: "/keywords/rankings", label: "Rankings", href: "/keywords/rankings" },
]

export function KeywordTabs() {
  const pathname = usePathname()
  return <SegmentedLinks label="Keyword views" options={TABS} active={pathname} className="mb-4" />
}
