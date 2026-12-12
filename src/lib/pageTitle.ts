import { siteConfig } from "@/app/siteConfig"

/** "Keywords · Athena", the browser tab title for a page. */
export function pageTitle(title?: string) {
  return { meta: [{ title: title ? `${title} · ${siteConfig.name}` : siteConfig.name }] }
}
