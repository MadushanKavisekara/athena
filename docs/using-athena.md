# Using Athena

[Back to the README](../README.md)

## Pages and features

Each site is a **workspace**, picked from the switcher at the top of the
sidebar.

**Channels**

- **Overview**: the headline numbers across every channel for the chosen date
  range, against the previous period.
- **Organic Search**: clicks, impressions, CTR and position, with an
  Google / All / Bing switch. The performance report supports country, device,
  query, page, search type and search appearance filters, custom dates, period
  and segment comparisons, metric tabs, selectable chart intervals and CSV
  exports. Browse and filter query, page, country, device, appearance and date
  breakdowns. Search terms and pages come straight from Google and Bing, so
  they reach back as far as those keep them (16 months for Google).
  Older history shows as daily totals only. See
  [search performance](search-performance.md) for availability and data
  limits. Native Search Console exports retain their own periods.
- **AI Search**: visits from ChatGPT, Perplexity, Gemini, Claude, Copilot and
  Grok (classified from GA4 or PostHog referrers), Bing's AI citation report
  (CSV upload) and the citation tracker. Add the questions your customers ask;
  with DataForSEO connected, Athena asks ChatGPT, Claude, Gemini and Perplexity
  each one (web search on), records whether the site was among the sources and
  who was cited instead, and keeps the answer to read. Run a question or all of
  them on a click (the button shows the most it can cost), or switch on a
  weekly check. Checks can also be logged by hand.

**Website**

These pages read the site's PostHog project live. Choose what counts in
Settings, Integrations, PostHog; only the pages you need join the menu:

- **Visitors**: how many people came, from where, what they opened and when.
- **Journeys**: what each person read before pressing your main button.
- **Bookings** (or Orders, Sales, Calls, Sign-ups, Leads): each one with its
  value and the visit behind it.
- **Recordings**: watch visits. PostHog's recorder hides what people type.

**Work**


- **Content**: a writing board (Planned, Research, Writing, Review, Published)
  with drag and drop, due dates, priority and blocked cards. A list view too.
  Click a blog to open it in a sidebar: read its notes and change any
  detail in place. Changes save by themselves.
- **Audits**: a full site audit every week, automatically, or with one
  button whenever you like. Page checks, duplicate
  copy, broken links, Search Console 404s and mobile page weight, scored and
  ordered by importance, with fixes you can mark as done.
- **Indexing**: Google URL Inspection over sitemap pages and pages with recent
  impressions (up to 300 a run), explained in plain words, with pages that
  dropped out of the index flagged. Runs every week, automatically. A run that
  can't reach every page in time starts with the rest next time.

**Signals**

- **Keywords**: a Targets tab for the keywords you want to rank for (priority,
  intent, topic, current Google position, whether Google's AI Overview cites
  the site, start a blog from one) and a
  Rankings tab for tracked positions. Positions fill in every morning from
  Search Console (Google's average position for that exact search), and
  imported or hand-entered positions take priority.
- **Competitors**: rival domains compared on top keywords from Semrush or
  Ahrefs exports. Gaps can be added to your targets.
- **Backlinks**: dated snapshots of referring domains, backlinks, domain
  rating and new or lost domains.
- **Annotations**: a timeline of algorithm updates, launches and other events,
  drawn on the charts.

**Research**

- **Keyword Explorer**: the keywords a domain or page ranks for, with
  position changes, estimated traffic, difficulty, intent and trend. Tick
  keywords to add them to Keywords or the content board.
- **Competitor Explorer**: sites ranking for the same keywords, on a map of
  shared keywords against traffic.
- **Backlink Explorer**: linking sites, anchors, new links by month and your
  most linked pages.
- **SERP Explorer**: every block on a Google results page in order, with a
  page map showing where you appear. Add "People also ask" questions to the
  content board.
- **AI Visibility**: how often ChatGPT and Google's AI Overviews mention a
  domain, the questions behind those answers, whether the site was a source,
  and which websites the answers drew on. Tick questions to track them or to
  plan content for them.
- **Saved Research**: every past search, filterable by tool. Opening one makes
  no provider request. New searches need a connected DataForSEO account; the
  Search button shows the most each one can cost.

Open **Settings > Sidebar** to reorder sections
and pages within each section. Use the drag handles or up/down arrows, then
**Save changes**. The order belongs to your account and applies across
workspaces and devices.

The switches turn pages off for the current website only. A turned-off page
leaves the sidebar, and a section whose pages are all off disappears. Its saved
data is kept. Opening a turned-off page from a bookmark shows a note with a
**Turn it back on** button. Turning off Audits or Indexing also pauses its
weekly check. Overview is always on.

**Reset to default**, followed by **Save changes**, restores the original order
(Signals before Research) and turns every page back on. Cancel discards changes.

**Settings**

Settings has a menu down its left side, in three groups.

- **This workspace**
  - **General**: the website's name, domain and research market, plus
    archive and delete.
  - **Integrations**: every connection, grouped as search engines (Search
    Console, Bing), website analytics (Google Analytics, PostHog) and SEO data
    (DataForSEO, rank tracking and backlink files). Each row shows its status
    and opens in place to connect, change or sync it. IndexNow and the most
    recent updates sit below.
  - **Import and enter data**: uploads (Search Console ZIP, Ahrefs or Semrush
    CSV), a form to enter a number by hand with your past entries, and quick
    links to log a blog, backlink, keyword position, AI citation or note.
  - **Sharing**: invite people, choose whether they view or edit and which
    pages they see, and preview it as them. Also a private, read-only link to
    the Overview for anyone without an account.
- **Your account**: Profile (theme, photo, delete account), Workspaces (every
  website, add one, restore an archived one), AI agents (see
  [AI agents](ai-agents.md)), AI search (the referrer list) and Sidebar (order and which pages show).
- **Admin**, for whoever runs the installation: People and sign-up.
- **Notifications**: the bell in the header. It reports a source that didn't
  update (cleared once it updates again), each weekly audit and index check,
  and pages that dropped out of Google. Opening it marks everything read.

## What runs on its own

Every morning at 00:45 UTC:

- Search Console, Google Analytics, PostHog and Bing update, and keyword positions fill
  in from Search Console.
- Each site gets a site audit and an index check when its last one is a week
  old. A failed one is tried again the next morning.
- Sites with the weekly AI check switched on have every tracked question asked
  again, within the DataForSEO daily limit, and get one notification with the
  result.

A website that was just connected doesn't wait for the morning: its first
update runs within the hour.

Paid DataForSEO research never runs on its own. The weekly AI check is the
one exception, and only when you switch it on.

## Entering and importing data

- **Search Console ZIP:** download the complete *Performance on Search* export
  and upload it in Settings, Import and enter data. It checks the page domain against the
  workspace, loads Chart.csv as daily metrics and keeps Queries, Pages,
  Countries, Devices and Search appearance attached to the export period.
  Re-uploading the same ZIP does not duplicate it.
- **Ahrefs or Semrush CSV:** keyword positions and backlinks. Competitor
  exports go in on the Competitors page; uploads whose URLs belong to another
  site are refused.
- **Bing AI citations:** Bing has no API for its AI Performance report, so the
  AI Search page takes its CSV export.
- **By hand:** daily metrics in Settings, Import and enter data (counts and
  average position, never CTR), and blogs, backlinks, keyword positions, AI citations and
  notes on their own pages. Saving a value for an existing date replaces it,
  and a later import keeps the manual correction.

See [integrations](integrations.md) for Google, PostHog and Bing connection setup.
