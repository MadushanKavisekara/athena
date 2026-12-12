/**
 * Google's URL Inspection answers in its own words ("Crawled - currently not
 * indexed"). This turns each answer into what it means and what to do about
 * it, and sorts it into one of four groups the page counts.
 */
export type IndexGroup = "indexed" | "problem" | "expected" | "unknown"

export type IndexExplanation = {
  group: IndexGroup
  /** Short, plain label for the table. */
  label: string
  /** One sentence: what to do, or why it's fine. */
  advice: string
}

const EXPLAIN: { match: RegExp; explain: IndexExplanation }[] = [
  {
    match: /^(submitted and indexed|indexed, not submitted in sitemap|indexed)/i,
    explain: { group: "indexed", label: "On Google", advice: "Nothing to do." },
  },
  {
    match: /crawled - currently not indexed/i,
    explain: {
      group: "problem",
      label: "Visited, not added",
      advice: "Google read it and passed. Make it more useful than similar pages and link to it from strong pages.",
    },
  },
  {
    match: /discovered - currently not indexed/i,
    explain: {
      group: "problem",
      label: "Found, not visited yet",
      advice: "Google knows the address but hasn't read it. Link to it from other pages, then request indexing in Search Console.",
    },
  },
  {
    match: /noindex/i,
    explain: {
      group: "problem",
      label: "Page says don't index",
      advice: "The page asks Google to leave it out. Remove the noindex setting if you want it found.",
    },
  },
  {
    match: /robots\.txt/i,
    explain: {
      group: "problem",
      label: "Blocked by robots.txt",
      advice: "Your robots.txt file stops Google reading it. Remove the rule if the page should be found.",
    },
  },
  {
    match: /soft 404/i,
    explain: {
      group: "problem",
      label: "Looks empty to Google",
      advice: "Google thinks the page has no real content. Add content, or remove the page and redirect it.",
    },
  },
  {
    match: /not found \(404\)|404/i,
    explain: {
      group: "problem",
      label: "Page not found",
      advice: "The address returns 404. Redirect it to the closest live page, or take it out of your sitemap.",
    },
  },
  {
    match: /server error|5xx/i,
    explain: {
      group: "problem",
      label: "Server error",
      advice: "Your server failed when Google visited. Check the page loads, then request indexing again.",
    },
  },
  {
    match: /401|403|unauthorized|forbidden/i,
    explain: {
      group: "problem",
      label: "Google was refused",
      advice: "The page asked for a login or refused Google. Make it public if it should be found.",
    },
  },
  {
    match: /redirect error/i,
    explain: {
      group: "problem",
      label: "Broken redirect",
      advice: "The redirect loops or goes nowhere. Point it straight at a live page.",
    },
  },
  {
    match: /duplicate.*different canonical|duplicate without user-selected canonical/i,
    explain: {
      group: "problem",
      label: "Seen as a copy",
      advice: "Google treats this as a copy of another page. Make it clearly different, or point it to the main version.",
    },
  },
  {
    match: /page with redirect/i,
    explain: {
      group: "expected",
      label: "Redirects elsewhere",
      advice: "Fine if the redirect is on purpose. Take the old address out of your sitemap.",
    },
  },
  {
    match: /alternate page with proper canonical/i,
    explain: {
      group: "expected",
      label: "Points to main version",
      advice: "Fine. Google indexes the main version instead.",
    },
  },
  {
    match: /unknown to google/i,
    explain: {
      group: "unknown",
      label: "Never seen by Google",
      advice: "Google has no record of this page. Add it to your sitemap and link to it, then request indexing.",
    },
  },
]

export function explainCoverage(coverageState: string | null, verdict: string | null): IndexExplanation {
  if (coverageState) {
    const hit = EXPLAIN.find((e) => e.match.test(coverageState))
    if (hit) return hit.explain
  }
  if (verdict === "PASS") return EXPLAIN[0].explain
  return {
    group: verdict === "FAIL" ? "problem" : "unknown",
    label: coverageState ?? "Not checked",
    advice: "Open it in Search Console for Google's full answer.",
  }
}
