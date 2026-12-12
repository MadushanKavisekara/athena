/**
 * The app's colour theme, chosen in Settings > Profile or the account menu.
 * Kept in a cookie so the server can paint the right theme from the first
 * byte; "system" follows the device and is settled by a tiny script in the
 * page head before anything is drawn.
 */
export type ThemeChoice = "system" | "light" | "dark"

export const THEME_COOKIE = "athena_theme"
export const DEFAULT_THEME: ThemeChoice = "dark"

export function parseTheme(value: string | undefined | null): ThemeChoice {
  return value === "light" || value === "dark" || value === "system" ? value : DEFAULT_THEME
}

/** Runs in <head> before the body paints: sets `light` or `dark` on <html>. */
export const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(\\w+)/);var t=m?m[1]:"${DEFAULT_THEME}";var l=t==="light"||(t==="system"&&matchMedia("(prefers-color-scheme: light)").matches);var e=document.documentElement;e.classList.toggle("light",l);e.classList.toggle("dark",!l);e.style.colorScheme=l?"light":"dark"}catch(_){}})()`

/** Applies a choice now and remembers it for a year on this browser. */
export function applyTheme(choice: ThemeChoice) {
  document.cookie = `${THEME_COOKIE}=${choice}; path=/; max-age=31536000; samesite=lax`
  const light = choice === "light" || (choice === "system" && window.matchMedia("(prefers-color-scheme: light)").matches)
  const root = document.documentElement
  root.classList.toggle("light", light)
  root.classList.toggle("dark", !light)
  root.style.colorScheme = light ? "light" : "dark"
  window.dispatchEvent(new CustomEvent("athena-theme", { detail: choice }))
}

export function currentTheme(): ThemeChoice {
  if (typeof document === "undefined") return DEFAULT_THEME
  const match = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(\\w+)`))
  return parseTheme(match?.[1])
}
