import * as React from "react"
import { applyTheme, currentTheme, DEFAULT_THEME, type ThemeChoice } from "@/lib/theme"
import { cx, focusRing } from "@/lib/utils"

const OPTIONS: { id: ThemeChoice; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
]

function subscribe(onChange: () => void) {
  window.addEventListener("athena-theme", onChange)
  return () => window.removeEventListener("athena-theme", onChange)
}

/** The person's theme choice, kept in step across the page. */
export function useThemeChoice() {
  const choice = React.useSyncExternalStore(subscribe, currentTheme, () => DEFAULT_THEME)
  return [choice, (next: ThemeChoice) => applyTheme(next)] as const
}

/** System / Light / Dark, as a small switch. */
export function ThemeSwitcher({ className }: { className?: string }) {
  const [choice, choose] = useThemeChoice()
  return (
    <div role="radiogroup" aria-label="Theme" className={cx("inline-flex rounded-[9px] bg-(--bg) p-[3px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_6%,transparent)]", className)}>
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={choice === option.id}
          onClick={() => choose(option.id)}
          className={cx(
            "rounded-[7px] px-3 py-1.5 text-[13px]",
            choice === option.id
              ? "selected text-(--fg)"
              : "text-(--muted) hover:text-(--fg)",
            focusRing,
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/**
 * While "System" is chosen, follow the device when it switches between light
 * and dark (at sunset, say) without a reload.
 */
export function ThemeWatcher() {
  React.useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)")
    const onChange = () => {
      if (currentTheme() === "system") applyTheme("system")
    }
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])
  return null
}
