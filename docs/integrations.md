# Data integrations

[Back to the README](../README.md)

Create one Google Cloud project and enable the Search Console, Google Analytics
Data and Google Analytics Admin APIs. Create an OAuth 2.0 Web application
client with these redirect URIs, for `http://localhost:3000` and every address
the app is served on:

- `/api/auth/google/callback` (connecting Search Console and Analytics)
- `/api/auth/login/callback` (signing in to the app)

Copy [`.env.example`](../.env.example) to `.env.local`. Set
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from the OAuth client. Generate
separate values for `OAUTH_TOKEN_ENCRYPTION_KEY` and `SESSION_SECRET` by running
this command twice:

```bash
openssl rand -base64 32
```

Use Connect Google in Settings, Integrations. The app lists the Search Console and GA4
properties available to that account, so property ids never need copying by
hand.

Bing uses one Bing Webmaster Tools API key for all workspaces, entered in
Settings, Integrations and stored encrypted. Each workspace then picks its site from the
account's verified list.

A Cloudflare cron trigger runs the morning schedule once a day at 00:45 UTC
(`scheduleJobs()` in `src/server/jobs.ts`). It works out what is due and puts
each job on the `athena-jobs` queue: the daily update for every connected
source, and a weekly audit, index check and AI check (see
`src/lib/jobs/schedule.ts`). The queue runs each job on its own. A
second trigger runs every hour, only for the first update of websites that
never had a successful one. The `/api/cron/sync` and `/api/cron/job` routes
do the same work over HTTP and require `CRON_SECRET`, but work after a
response only gets about 30 seconds there. Sources that failed last time are retried, failures and weekly results
land in the owner's notification bell, and Sync now in Settings, Integrations
pulls immediately.

The daily update saves daily totals only. Search terms and pages are not
stored: pages ask Search Console and Bing for them when needed
(`src/lib/searchDetail.ts`). The Search Console update also asks for the
positions of tracked keywords only (one regex filter for just those keywords)
and saves them in `keyword_rankings` with source `gsc`, below CSV and manual.

See [deployment](deployment.md) for the database and production settings.

## AI search through DataForSEO

The same DataForSEO connection powers three AI features. All go through
`runPaid()` in `src/lib/dataforseo/paid.ts`, the same reserve, collect once,
record the reported charge flow as the Explorers, so the daily limit covers
them and an unknown charge keeps its reservation.

- **Citation tracker** (AI Search): `ai_optimization/{chat_gpt,claude,gemini,perplexity}/llm_responses/live`
  with `web_search: true` (Perplexity always searches). The model is picked
  from the free `llm_responses/models` list: a fast, low-cost model that can
  search. Citations come from the answer's annotations and search results;
  the site counts as cited when one of them is on its domain. Each answer
  reserves a ceiling (`AI_ANSWER_CEILING`) because the AI company's token cost
  is only known afterwards. Answers are stored on `ai_citations` with source
  `dataforseo`. Tracked questions and the weekly schedule are settings rows
  (`ai_prompts:<workspace>`, `ai_checks:<workspace>`). The weekly job (`ai` in
  `src/lib/jobs/schedule.ts`) runs only when switched on and connected.
- **AI Visibility** (Research): `llm_mentions/target_metrics/live` and
  `llm_mentions/search_mentions/live` for the domain, two paid calls.
- **AI Overviews** (Keywords): the regular SERP call with
  `load_async_ai_overview: true`, saved on `keywords.ai_overview*`.

Rates come from the account's price list when it has them, otherwise from
DataForSEO's published prices (`DEFAULT_AI_PRICES`). Run `pnpm test:ai-search`.

## PostHog

For sites that use PostHog instead of, or as well as, Google Analytics. Open
**Settings > Integrations > PostHog**, choose US or EU Cloud, and enter the
project ID and a personal API key with the **Query Read** and **Session
recording Read** permissions. Athena
runs a tiny test query before saving, then loads up to 16 months of history.
The key is stored encrypted per workspace (`settings` key `posthog:<id>`) and
only the region and project ID reach the browser.

Each morning it reads the project's `sessions` table through the query API:
sessions whose channel is Organic Search become `sessions`, and sessions whose
entry referring domain matches the AI referrer list become `ai_sessions` and
`ai_engaged_sessions` (more than one pageview or at least ten seconds), with
the landing page kept for the AI Search breakdown. Referrer rules that include
a path (such as `bing.com/chat`) are skipped, because PostHog keeps only the
host and they would count ordinary Bing searches.

### Visitors, results and recordings

The Website section of the menu reads the same project live, and stores none
of it. **What to count**, under the PostHog connection, decides which pages a
website has:

| Page | Shows once |
| --- | --- |
| Visitors, Recordings | PostHog is connected |
| Journeys | a button is chosen |
| Bookings, Orders, Sales, Calls, Sign-ups or Leads | someone picks what people should do here, and the event sent for each one |

Nothing is chosen automatically, because it depends on the business. The
choices are saved under the `settings` key `visitors:<id>`. Send events without
names or contact details; the form takes a link to the place that has them.

Recordings also need the **Session recording Read** permission. They are
fetched when opened, played in the page and never saved. Answers from PostHog
are kept in the server's memory for five minutes. Implementation:
[questions](../src/lib/visitors/queries.ts), [answers](../src/lib/visitors/load.ts),
[menu](../src/lib/visitors/pages.ts). Run `pnpm test:visitors`. The world map's
dots are made once by `node scripts/build-world-map.mjs`.

### Daily figures

PostHog figures are written with source `posthog`, one step below GA4, so a
site with both keeps Google Analytics' numbers and its assistant breakdown.
Long ranges are read in 92-day parts because PostHog stops a query after ten
seconds. Implementation: [client](../src/lib/posthog/api.ts),
[sync](../src/lib/sync/posthog.ts). Run `pnpm test:posthog`.

## DataForSEO

Open **Settings > Integrations > DataForSEO**, enter your API login and API password from the
[provider dashboard](https://app.dataforseo.com/api-access), and choose a daily
workspace limit in USD. The API password differs from the website login
password. Athena checks account details and pricing before storing the
credentials encrypted with `OAUTH_TOKEN_ENCRYPTION_KEY`.

Connecting successfully does not confirm account verification. If a search
returns code `40104`, complete verification in the
[DataForSEO dashboard](https://app.dataforseo.com/), then request a new estimate
and collect again. Code `40207` means the provider's API Access IP restrictions
blocked Athena's server. An HTTP 403 without a recognized API code does not
establish an account or endpoint restriction; contact DataForSEO support if it
persists. Athena retains the spending reservation when that charge is unknown.

Open a tool under **Research**: **Keyword Explorer**, **Competitor Explorer**,
**Backlink Explorer** or **SERP Explorer**. Each has its own page. Choose the
target and, where applicable, market and language. **Saved Research** lets you
search past collections and reopen results without a provider request.
SERPs support desktop and mobile. Keyword and competitor research use the
provider's desktop database. Backlinks use its global index.

The **Search** button shows the most the search can cost, from the last
checked account rates, and clicking it is the approval. Athena then re-reads the
provider's rates and collects only if the fresh estimate is no higher than the
price shown. If it rose, nothing is collected and the button shows the new
price for a second click. **Refresh** on a saved result works the same way.
There are no scheduled DataForSEO calls in the daily sync. Sorting, filtering,
pagination, saved views, CSV export, and adding keywords or questions to the
Keywords page and content board all use stored results without calling the
provider again. Explorer links prepare the next search; they never purchase
data just by being opened.

Collection is bounded to 500 rows per research request or one SERP page with
depth 10. Backlinks default to one link per linking site; choose **Every link**
to list them all. Supported markets and languages appear in the search bar.
These saved samples are not a complete reconstruction of the provider's
database. A saved view retains filters and sorting on that snapshot; it does
not refresh itself.

Results keep the provider's search intent, estimated traffic, position changes
and 12-month volume trend for keywords, link context and site rank for
backlinks, and every block of the results page (AI Overview, local pack, People
also ask and others) for SERPs. Collections saved before October 2026 kept
fewer fields and show a dash in those columns until refreshed. Backlink
"strength" is DataForSEO's domain rank shown out of 100. It is not Ahrefs DR.

The workspace limit covers collections made by your login here and resets at
midnight UTC. Pending and uncertain charges remain reserved. Set the limit to
zero to pause collection. Use DataForSEO's own account limits to cap spending
across other applications and workspaces. Displayed balance is the last checked
balance, refreshed on each search.

If a paid request times out, Athena does not retry it. Open its history entry
and check the provider usage ledger. After two minutes, **Resolve an unknown
charge** lets you record the verified amount, including zero if no charge was
made. This releases the reservation without sending another request. If a
response cannot be read, the provider's reported charge is still recorded.

Credentials, saved research and budgets belong to the signed-in person
within the selected workspace. Disconnecting
removes the provider secret, but preserves saved results
and spending records. Removing the user or workspace cascades to the new data.

Semrush and Ahrefs remain export-based integrations in Athena. Their public-app
API connections, scheduled rank tracking, AI visibility collection and paid
On-Page crawls are not part of this release.

Implementation: [provider client](../src/lib/dataforseo/api.ts),
[request ledger](../src/db/seoResearch.ts), and
[server actions](../src/app/actions/dataforseo.ts). Run `pnpm test:dataforseo`
for provider-response fixtures and isolated database tests. These tests never
spend provider credit or use the live database.

Provider contracts: [account and pricing response](https://docs.dataforseo.com/v3/appendix/user_data/),
[ranked keywords](https://docs.dataforseo.com/v3/dataforseo_labs-google-ranked_keywords-live/),
[competing domains](https://docs.dataforseo.com/v3/dataforseo_labs-google-competitors_domain-live/),
[backlinks](https://docs.dataforseo.com/v3/backlinks-backlinks-live/),
and [live SERPs](https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/).
