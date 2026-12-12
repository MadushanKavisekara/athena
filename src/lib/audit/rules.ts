import { THRESHOLDS as T, normPath, pageId } from "./config"
import type { RawIssue, SitewideFix } from "./types"

/** What the crawl learned about one page. */
export type PageFacts = {
  url: string
  path: string
  type: string
  status: number
  error?: string
  title: string
  desc: string
  canonical: string
  noindex: boolean
  h1: string[]
  utmScript: boolean
  riv: number
  schema: string[]
  bpDesc: string | null
  authorUrl: string | null
  imgTotal: number
  imgNoAlt: number
  imgUnresized: number
  emptyLinks: number
  out: string[]
  extBody: string[]
  inAll: string[]
  dupShare?: number
  dupWith?: string | null
}

export type SiteFacts = {
  host: string
  base: string
  framer: boolean
  /** YYYY-MM of the run */
  month: string
  homeTitle: string
  homeDesc: string
  sharedH1: string[]
  sitemapTotal: number
  sitemapLastmod: number
  robots: { status: number; sitemapListed: boolean }
  retired: { path: string; impressions: number; clicks: number; status: number }[]
  pages: Record<string, PageFacts>
}

export type GscPage = { c: number; i: number; p: number | null }
export type GscOddRow = { page: string; impressions: number }
export type PerfResult = { mb: number; rivMb: number; lcp: number }
export type LinkReport = {
  checked: number
  unknown: number
  brokenExternal: Record<string, { status: string | number; on: string[] }>
  brokenInternal: Record<string, { status: string | number; on: string[] }>
}

export function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

const code = (t: string) => `<code>${escapeHtml(t)}</code>`
const fmt = (n: number) => n.toLocaleString("en-US")

/** Site-wide fixes. Framer sites get Framer menu paths, others get general wording. */
export function sitewideRules(site: Pick<SiteFacts, "host" | "framer">): Record<string, SitewideFix> {
  const f = site.framer
  const host = site.host.replace(/^www\./, "")
  return {
    utm: {
      sev: "crit",
      cat: "Technical",
      title: "Internal links get ?utm_campaign= added after the page loads",
      ev: `A script in the page rewrites every internal link after load, e.g. ${code("./blog")} becomes ${code(`https://${host}/blog?utm_campaign=branding`)}. Google renders JavaScript, so it sees those URLs and can pick them as the main version. It also breaks ${code("tel:")} and ${code("mailto:")} links and overwrites GA4 session source.`,
      steps: [
        f
          ? `In Framer, check Site Settings > General > Custom Code, the template code and each page's code for the script that appends ${code("utm_campaign")}.`
          : `Find the site-wide custom code or tag that appends ${code("utm_campaign")} to links.`,
        `Delete it. If outbound clicks need tracking, limit it to those links (for example ${code("cal.com")} or ${code("buy.stripe.com")}).`,
        `Re-render the page and confirm no ${code(host)} link contains ${code("utm_")}.`,
      ],
      where: f ? "Framer custom code (site, template, page)" : "Site-wide custom code",
    },
    nolinks: {
      sev: "crit",
      cat: "Links",
      title: "No links from the homepage, service pages or case studies",
      ev: "Only blog posts link here, or nothing does. Google reads internal links as the main sign of which pages matter.",
      steps: [
        "Add a Services column to the global footer listing every service page.",
        `Add a Services dropdown to the header nav, as real ${code("<a href>")} links on mobile too.`,
        "Make each homepage service card link to its page, with the service name as anchor text.",
        "Add a Related services row (3 to 4 links) on every service page.",
        "Re-crawl: every commercial page should have 20+ inbound links, 3+ from non-blog pages.",
      ],
      where: "Global footer, header nav, homepage, service template",
    },
    sharedh1: {
      sev: "high",
      cat: "Technical",
      title: "A shared component is marked up as an H1",
      ev: "The same H1 text appears on many pages, so each of them has two H1s.",
      steps: [
        "Find the component that holds this text and change its text style to a paragraph or blockquote.",
        "Check one affected page: it should have one H1.",
      ],
      where: "Shared component",
    },
    rive: {
      sev: "high",
      cat: "Technical",
      title: "Heavy Rive animations load on page open",
      ev: "Rive animation files load when the page opens, not when scrolled into view. On mobile this makes the page very heavy.",
      steps: [
        "Replace each Rive component with an MP4/WebM loop under 300 KB, or a static image, at least on mobile.",
        "If Rive stays on desktop, load it only when visible and re-export without unused artboards.",
        "Load video players only when someone presses play.",
        "Target: under 3 MB and under 2.5 s LCP on PageSpeed mobile.",
      ],
      where: "Rive components, service template",
    },
    dup: {
      sev: "high",
      cat: "Content",
      title: "Page copy is shared with other pages",
      ev: "Most of this page's 8-word phrases also appear on another page. Google has no reason to rank near-copies.",
      steps: [
        "Rewrite the top half so at least 40% of sentences are unique to this page.",
        "Add what only this page can say: real deliverables, how the service works, 3 to 6 examples with case-study links, a FAQ for this service.",
        "Put the target query in the title, H1, first sentence and one H2.",
        "Move shared sections (pricing, comparison, testimonials) lower and keep them short.",
        "If it can't be made unique, 301 it into the closest page or set it to noindex.",
      ],
      where: "Page copy",
    },
    alt: {
      sev: "med",
      cat: "Technical",
      title: "Most images have no alt text",
      ev: "Shared strips (client logos, portfolio) usually account for most of the missing alt text on landing pages.",
      steps: [
        "Open the logo strip and testimonial components and set alt text once per logo (“Acme logo”).",
        "Set alt text on the remaining page images describing their content.",
      ],
      where: "Logo strip and testimonial components",
    },
    nodesc: {
      sev: "high",
      cat: "Content",
      title: "No meta description of its own",
      ev: "The page falls back to the homepage description, or has none, and the BlogPosting schema description is empty.",
      steps: [
        "Write a 120 to 155 character description that states the answer.",
        f
          ? "Paste it into the Meta Description field in the CMS item. The schema description fills from the same field."
          : "Add it in the post's SEO settings, and make sure the BlogPosting schema uses the same text.",
      ],
      where: f ? "Framer CMS, Meta Description field" : "Post SEO settings",
    },
    onelink: {
      sev: "med",
      cat: "Links",
      title: "Only the blog index links here",
      ev: "No other post links to this one.",
      steps: [
        "Add 3 to 5 contextual in-body links from topically matching posts, each with a different descriptive anchor.",
        "Build a Related articles block on the blog template that pulls 3 posts from the same category.",
      ],
      where: "Related blog posts, blog template",
    },
    author: {
      sev: "low",
      cat: "Technical",
      title: "Author URL in schema is not a URL",
      ev: `The BlogPosting ${code("author.url")} is a bare slug, so Google can't tie the author to a profile.`,
      steps: [
        f
          ? "In the Framer CMS Authors collection, set the Link field to the full profile URL (LinkedIn or an author page)."
          : "Set each author's profile link to a full URL (LinkedIn or an author page).",
        "Check the blog template's schema uses that full link.",
      ],
      where: f ? "CMS Authors collection, blog template schema" : "Author profiles, blog template schema",
    },
    noschema: {
      sev: "med",
      cat: "Technical",
      title: "No BlogPosting schema",
      ev: "The post has no BlogPosting structured data.",
      steps: [
        "Check the blog template's schema code is applied to every post.",
        "Validate in Google's Rich Results Test.",
      ],
      where: "Blog template schema code",
    },
  }
}

export function buildIssues(
  path: string,
  f: PageFacts,
  site: SiteFacts,
  gsc: Record<string, GscPage> | null,
  links: LinkReport | null,
  perf: Record<string, PerfResult>,
  samplesByType: Record<string, PerfResult & { path: string }>,
): RawIssue[] {
  const iss: RawIssue[] = []
  const add = (issue: RawIssue) => iss.push(issue)
  const typ = f.type
  const framer = site.framer

  if (f.status !== 200) {
    add({
      id: "status",
      sev: "crit",
      cat: "Technical",
      title: `Page returns ${f.status || "an error"}`,
      ev: `The sitemap lists this URL but it returned ${f.status || f.error || "no response"}.`,
      steps: ["Fix the page or remove it from the sitemap and redirect it."],
      where: "Page / sitemap",
    })
    return iss
  }

  // technical
  if (f.utmScript) add({ sw: "utm" })
  if (f.noindex) {
    add({
      id: "noindex",
      sev: "crit",
      cat: "Technical",
      title: "Page is set to noindex but listed in the sitemap",
      ev: "The robots meta tag says noindex.",
      steps: ["Remove noindex if the page should rank, or drop it from the sitemap."],
      where: "Page settings, SEO",
    })
  }
  if (f.canonical && normPath(f.canonical, f.url, site.host) !== path) {
    add({
      id: "canon",
      sev: "high",
      cat: "Technical",
      title: "Canonical points to another URL",
      ev: `Canonical is ${code(f.canonical)}.`,
      steps: ["Point the canonical at this page's own URL, or redirect this page."],
      where: "Page settings, SEO",
    })
  }
  const shared = f.h1.filter((h) => site.sharedH1.includes(h))
  const own = f.h1.filter((h) => !site.sharedH1.includes(h))
  if (shared.length && f.h1.length > 1) {
    const text = shared[0].replace(/^["“”\s]+|["“”\s]+$/g, "").slice(0, 140)
    add({ sw: "sharedh1", note: `Shared H1: “${escapeHtml(text)}”` })
  }
  if (!f.h1.length) {
    add({
      id: "noh1",
      sev: "high",
      cat: "Technical",
      title: "No H1",
      ev: "The page has no H1 heading.",
      steps: ["Add one H1 that names what the page is about, using the target query."],
      where: "Page heading",
    })
  } else if (own.length > 1) {
    add({
      id: "multih1",
      sev: "med",
      cat: "Technical",
      title: `${own.length} different H1s`,
      ev:
        "H1s: " +
        own.slice(0, 3).map((h) => `“${escapeHtml(h.slice(0, 90))}”`).join(" / ") +
        ". Hidden breakpoint copies can cause this; check which one renders.",
      steps: ["Keep one H1 per page. Make the others H2 or paragraph text."],
      where: "Page headings",
    })
  }
  const measured = perf[path]
  if (f.riv >= T.riveFiles || (measured?.rivMb ?? 0) > 1) {
    let note: string
    if (measured) {
      note = `${measured.mb.toFixed(1)} MB on mobile, ${measured.rivMb.toFixed(1)} MB of it Rive. Lab LCP ${measured.lcp.toFixed(1)} s.`
    } else {
      const sample = samplesByType[typ]
      note =
        `${f.riv} Rive files referenced.` +
        (sample ? ` The same template measured ${sample.mb.toFixed(1)} MB on ${code(sample.path)}.` : "")
    }
    add({ sw: "rive", note })
  } else if (measured && (measured.mb > T.heavyMb || measured.lcp > T.slowLcpS)) {
    add({
      id: "heavy",
      sev: "high",
      cat: "Technical",
      title: `Page weighs ${measured.mb.toFixed(1)} MB on mobile`,
      ev: `Mobile lab render: ${measured.mb.toFixed(1)} MB transferred, LCP ${measured.lcp.toFixed(1)} s.`,
      steps: [
        "Compress or lazy-load the largest assets.",
        "Target: under 3 MB and under 2.5 s LCP on PageSpeed mobile.",
      ],
      where: "Page assets",
    })
  }
  if (f.emptyLinks) {
    add({
      id: "emptylink",
      sev: "high",
      cat: "Technical",
      title: `${f.emptyLinks} link${f.emptyLinks > 1 ? "s" : ""} point to an empty https://`,
      ev: "A button or link has no destination, so it goes nowhere.",
      steps: ["Set the right URL on the button, or remove it."],
      where: "Page buttons",
    })
  }
  const tot = f.imgTotal
  const no = f.imgNoAlt
  if (tot && no >= 5 && no / tot >= 0.5) {
    if (typ === "Blog" || typ === "Case study") {
      add({
        id: "alt",
        sev: "low",
        cat: "Technical",
        title: `${no} of ${tot} images have no alt text`,
        ev: "Alt text describes an image to search engines and screen readers.",
        steps: ["Set alt text in the image fields describing the content (“Pricing page, September 2026”)."],
        where: framer ? "CMS images" : "Post images",
      })
    } else {
      add({ sw: "alt", note: `${no} of ${tot} unique images have no alt text.` })
    }
  }
  if (f.imgUnresized >= 5) {
    add({
      id: "unres",
      sev: "med",
      cat: "Technical",
      title: `${f.imgUnresized} images served without resizing`,
      ev: "Blog images uploaded without Framer's resize parameters download at full size.",
      steps: ["Compress each image to WebP under 200 KB and at most 1,600 px wide, then re-upload."],
      where: "CMS images",
    })
  }
  if (typ === "Blog") {
    if (!f.schema.includes("BlogPosting")) add({ sw: "noschema" })
    else if (f.authorUrl && !String(f.authorUrl).startsWith("http")) {
      add({ sw: "author", note: `author.url is ${code(String(f.authorUrl))}.` })
    }
  }

  // content
  const t = f.title
  const bare = site.host.replace(/^www\./, "").toLowerCase()
  if (!t) {
    add({
      id: "notitle",
      sev: "high",
      cat: "Content",
      title: "No title tag",
      ev: "The page has no title.",
      steps: ["Add a title under 60 characters with the target query first."],
      where: "Page settings, SEO",
    })
  } else {
    if (path !== "/" && (t === site.homeTitle || t.toLowerCase().startsWith(`${bare} - `))) {
      add({
        id: "hometitle",
        sev: "med",
        cat: "Content",
        title: "Title tag reuses the homepage title",
        ev: `“${escapeHtml(t)}” is the homepage title or a variant of it.`,
        steps: ["Write a title for what this page offers, with the target query first."],
        where: "Page settings, SEO",
      })
    }
    if (t.length > T.titleMax) {
      add({
        id: "titlelen",
        sev: "low",
        cat: "Content",
        title: `Title is ${t.length} characters`,
        ev: `Google truncates titles at about ${T.titleMax} characters.`,
        steps: ["Shorten it, keeping the target query at the start."],
        where: "Page settings, SEO",
      })
    }
    const years = [...t.matchAll(/\b(20\d\d)\b/g)].map((m) => Number(m[1]))
    const now = Number(site.month.slice(0, 4))
    if (typ === "Blog" && years.length && Math.max(...years) < now) {
      const g = gsc?.[path]
      add({
        id: "year",
        sev: "high",
        cat: "Content",
        title: `Title still says ${Math.max(...years)}`,
        ev:
          `A ${Math.max(...years)} label in ${now} makes the result look stale next to competitors.` +
          (g ? ` ${fmt(g.i)} impressions and ${fmt(g.c)} clicks in the period.` : ""),
        steps: [
          "Recheck every fact, price and tool in the post.",
          "Only then change the year in the title and H1.",
        ],
        where: framer ? "CMS item" : "Post",
      })
    }
  }
  const dsc = f.desc
  const generic = Boolean(dsc) && path !== "/" && dsc.toLowerCase() === site.homeDesc.toLowerCase()
  if (typ === "Blog" && (!dsc || generic || f.bpDesc === "")) {
    add({ sw: "nodesc" })
  } else if (!dsc || generic) {
    add({
      id: "desc",
      sev: "med",
      cat: "Content",
      title: generic ? "Uses the homepage meta description" : "No meta description",
      ev: "Google shows the homepage text or picks its own snippet.",
      steps: ["Write a 120 to 155 character description for this page."],
      where: "Page settings, SEO",
    })
  } else if (dsc.length > T.descMax) {
    add({
      id: "desclen",
      sev: "low",
      cat: "Content",
      title: `Meta description is ${dsc.length} characters`,
      ev: `Google truncates at about 155 to ${T.descMax} characters.`,
      steps: ["Trim to under 155 characters."],
      where: "Page settings, SEO",
    })
  }
  const ds = f.dupShare ?? 0
  if (ds >= T.duplicateShare) {
    const note = `${Math.round(ds * 100)}% of its 8-word phrases also appear on ${code(f.dupWith ?? "")}.`
    if (typ === "Blog") {
      add({
        id: "dupblog",
        sev: ds > 0.95 ? "crit" : "high",
        cat: "Content",
        title: "Post duplicates another post",
        ev: note,
        steps: [
          "Pick the stronger URL (clicks, links, intent).",
          "301 the other one to it and remove it from the sitemap and internal links.",
        ],
        where: "CMS, redirects",
      })
    } else {
      add({ sw: "dup", note })
    }
  }

  // links
  const inbound = [...new Set(f.inAll)].sort()
  const nonBlog = inbound.filter((q) => !["Blog", "Index"].includes(site.pages[q]?.type ?? ""))
  if (["Service", "Hire", "Landing"].includes(typ) && !nonBlog.length) {
    add({
      sw: "nolinks",
      note: inbound.length
        ? `${inbound.length} inbound links, all from blog posts.`
        : "0 inbound links from any page.",
    })
  }
  if (typ === "Blog" && inbound.filter((q) => !/^\/(blog|articles|posts)$/.test(q)).length === 0) {
    add({ sw: "onelink" })
  }
  if (links) {
    const bad = Object.entries(links.brokenExternal)
      .filter(([, v]) => v.on.includes(path))
      .map(([u]) => u)
    if (bad.length) {
      add({
        id: "extlinks",
        sev: "med",
        cat: "Content",
        title: `${bad.length} broken outbound link${bad.length > 1 ? "s" : ""}`,
        ev: "Dead: " + bad.slice(0, 6).map((u) => code(u.slice(0, 90))).join(", ") + ".",
        steps: ["Replace each with a live source, or remove the link."],
        where: "Post body",
      })
    }
    const badInternal = Object.entries(links.brokenInternal)
      .filter(([, v]) => v.on.includes(path))
      .map(([q]) => q)
    if (badInternal.length) {
      add({
        id: "intlinks",
        sev: "high",
        cat: "Links",
        title: `Links to ${badInternal.length} page${badInternal.length > 1 ? "s" : ""} that return 404`,
        ev: "Dead internal targets: " + badInternal.slice(0, 8).map(code).join(", ") + ".",
        steps: ["Redirect each dead URL, or update the link to the live page."],
        where: "Page body, redirects",
      })
    }
  }

  // search console opportunities
  const g = gsc?.[path]
  if (g && g.p) {
    if (g.p >= 8 && g.p <= 20 && g.i >= T.edgeMinImpr) {
      add({
        id: "edge",
        sev: "low",
        cat: "Content",
        title: `Sits at position ${g.p.toFixed(1)}, on the edge of page 1`,
        ev: `${fmt(g.i)} impressions and ${fmt(g.c)} clicks at an average position of ${g.p.toFixed(1)}.`,
        steps: [
          "Add 5+ contextual internal links from related pages.",
          "Recheck the facts, put the main query in the title and first H2, and open with a 40 to 60 word answer.",
        ],
        where: "Page body, related pages",
      })
    }
    if (g.p <= 5 && g.i >= T.noclickMinImpr && g.c / Math.max(g.i, 1) < 0.005) {
      add({
        id: "noclick",
        sev: "low",
        cat: "Content",
        title: "Ranks top 5 but almost nobody clicks",
        ev: `${fmt(g.i)} impressions, ${fmt(g.c)} clicks at position ${g.p.toFixed(1)}.`,
        steps: [
          "Search the main query in an incognito browser and screenshot the result.",
          "If an AI Overview answers it, move on. If the snippet is weak, rewrite the title and description.",
        ],
        where: "Google results, page settings",
      })
    }
  }
  return iss
}

export function siteIssues(site: SiteFacts, gscOdd: GscOddRow[], isExcluded: (p: string) => boolean): RawIssue[] {
  const iss: RawIssue[] = []
  if (site.retired.length) {
    const rows = site.retired.slice(0, 15)
    const total = site.retired.reduce((t, r) => t + r.impressions, 0)
    iss.push({
      id: "retired",
      sev: total > 1000 ? "crit" : "high",
      cat: "Technical",
      title: `${site.retired.length} URLs Google still shows return 404`,
      ev:
        "Search Console still shows impressions for: " +
        rows.map((r) => `${code(r.path)} (${fmt(r.impressions)})`).join(", ") +
        ".",
      steps: [
        site.framer
          ? "Framer > Site Settings > Redirects: add a permanent redirect for each URL to its closest live page."
          : "Add a permanent (301) redirect for each URL to its closest live page.",
        "Re-check next month that each returns 301/308.",
      ],
      where: site.framer ? "Framer redirects" : "Redirects",
    })
  }
  const utmRows = gscOdd.filter((r) => {
    if (!r.page.includes("utm_")) return false
    const p = normPath(r.page.split("?")[0], site.base, site.host)
    return !isExcluded(p ?? "")
  })
  if (utmRows.length) {
    const top = [...utmRows].sort((a, b) => b.impressions - a.impressions).slice(0, 6)
    iss.push({
      id: "utmindexed",
      sev: "crit",
      cat: "Technical",
      title: `Google reports ${utmRows.length} ?utm_campaign URLs`,
      ev:
        "Tracking URLs are getting impressions instead of the clean URLs: " +
        top.map((r) => `${code(r.page.replace(site.base, ""))} (${fmt(r.impressions)})`).join(", ") +
        ".",
      steps: [
        "Remove the utm script (see the site-wide fix).",
        "In Search Console, run URL Inspection on each clean URL and request indexing.",
      ],
      where: "Search Console",
      also: "utm",
    })
  }
  if (site.sitemapTotal > 0 && site.sitemapLastmod === 0) {
    iss.push({
      id: "lastmod",
      sev: "low",
      cat: "Technical",
      title: "Sitemap has no lastmod dates",
      ev: `None of the ${site.sitemapTotal} sitemap URLs has a lastmod date, so Google can't tell what changed.`,
      steps: [
        "Check whether your site builder can add lastmod dates; if not, resubmit the sitemap after big updates.",
      ],
      where: "Sitemap",
    })
  }
  if (site.sitemapTotal === 0) {
    iss.push({
      id: "nositemap",
      sev: "high",
      cat: "Technical",
      title: "No sitemap found",
      ev: `Nothing was found at ${code(`${site.base}/sitemap.xml`)}, so pages were found by following links instead.`,
      steps: [
        "Publish a sitemap.xml listing every page you want in Google.",
        "Submit it in Search Console under Sitemaps.",
      ],
      where: "Sitemap",
    })
  }
  if (site.robots.status !== 200 || !site.robots.sitemapListed) {
    iss.push({
      id: "robots",
      sev: "med",
      cat: "Technical",
      title: "robots.txt is missing or doesn't list the sitemap",
      ev: `robots.txt returned ${site.robots.status || "no response"}.`,
      steps: ["Add robots.txt with a Sitemap: line."],
      where: "Site settings",
    })
  }
  return iss
}

export { pageId }
