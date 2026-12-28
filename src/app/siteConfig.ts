import { RESEARCH_PAGES } from "@/lib/researchNavigation"

export const siteConfig = {
  name: "Athena",
  description: "Open-source dashboard for SEO & AI search",
} as const

export type NavItem = {
  name: string
  href: string
}

export type NavGroup = { id: string; section: string; items: NavItem[] }

export const navigation: NavGroup[] = [
  {
    id: "channels",
    section: "Channels",
    items: [
      { name: "Overview", href: "/" },
      { name: "Organic Search", href: "/organic" },
      { name: "AI Search", href: "/ai-search" },
    ],
  },
  {
    // Live from the website's PostHog project. Each page shows only once a
    // website has set it up (src/lib/visitors/pages.ts).
    id: "website",
    section: "Website",
    items: [
      { name: "Visitors", href: "/visitors" },
      { name: "Journeys", href: "/journeys" },
      // Named after what the website counts: Bookings, Orders, Calls and so on.
      { name: "Results", href: "/results" },
      { name: "Recordings", href: "/recordings" },
    ],
  },
  {
    id: "work",
    section: "Work",
    items: [
      { name: "Content", href: "/content" },
      { name: "Audits", href: "/audits" },
      { name: "Indexing", href: "/indexing" },
    ],
  },
  {
    id: "signals",
    section: "Signals",
    items: [
      { name: "Keywords", href: "/keywords" },
      { name: "Competitors", href: "/competitors" },
      { name: "Backlinks", href: "/backlinks" },
      { name: "Annotations", href: "/annotations" },
    ],
  },
  {
    id: "research",
    section: "Research",
    items: RESEARCH_PAGES.map(({ name, href }) => ({ name, href })),
  },
]

export const sidebarFooter: NavItem = { name: "Settings", href: "/settings" }
