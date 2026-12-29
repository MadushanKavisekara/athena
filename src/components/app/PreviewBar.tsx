import { useTransition } from "react"
import { Button } from "@/components/Button"
import { endPreview } from "@/actions/access"
import { useRouter } from "@/lib/router/navigation"

/** Across the top while an owner looks at their website as someone else sees it. */
export function PreviewBar({ label, summary }: { label: string; summary: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-(--line) bg-[color-mix(in_srgb,var(--accent)_12%,var(--bg))] px-4 py-2 text-[13px] leading-[18px] text-(--fg) lg:px-6">
      <span className="min-w-0 break-words">Previewing as <span className="font-semibold">{label}</span></span>
      <span className="flex-1 text-(--fg-3)">{summary}</span>
      <Button
        variant="secondary"
        isLoading={pending}
        onClick={() => start(async () => {
          await endPreview()
          router.push("/settings/sharing")
        })}
      >
        Back to their access
      </Button>
    </div>
  )
}
