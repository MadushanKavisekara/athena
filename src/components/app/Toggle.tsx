import { cx, focusRing } from "@/lib/utils"

/** A small on/off switch. */
export function Toggle({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cx("relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors disabled:opacity-40", on ? "bg-blue-500" : "bg-(--ink)/[0.12]", focusRing)}>
    <span className={cx("size-3 rounded-full bg-white transition-transform", on ? "translate-x-3.5" : "translate-x-0.5")} aria-hidden />
  </button>
}
