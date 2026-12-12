# Search performance

Open Organic Search. The compact toolbar provides source, period, comparison
and country menus. Filters opens a settings dialog for device, query/page,
search type, appearance and advanced comparisons. Apply a selection to update
the chart, headline metrics and both original query/page tables together. Changing chart metrics, table sorting or pagination uses the
results already loaded and makes no new Google request.

## Filters and comparisons

- Period: 7 or 28 days, 3, 6 or 12 months, the available 16-month window, or custom
  dates. The 24-hour view shows recent hourly values in Pacific time.
- Comparison: previous period, the same dates a year earlier, a custom period, or
  two countries, devices, queries, pages, appearances or search types. Turn
  comparison off to view a single period. Only one comparison is active at once.
- Country and device: combine them with other filters, for example Sri Lanka
  and Mobile.
- Query and page: exact match, contains, exclusions, or a matching/nonmatching
  RE2 expression. A regex can describe multiple brand terms or URL groups.
- Search type: Web, Image, Video, News, Discover or Google News.
- Search appearance: choose from the appearances returned for the property,
  search type and period.

Filters combine with AND. Comparing a dimension replaces that dimension's single
filter with segment A and segment B, keeping the other filters. The solid chart
lines show A; dashed lines show B. Period comparisons align each period's first
day. When the periods differ in length, totals are not normalized and unmatched
comparison days remain unavailable.

Click a query, page, country, device or appearance row to filter the report by
that value. Remove a filter using its chip, or Reset filters to clear the report.
Applied settings live in the URL and survive reloads. A URL still requires
sign-in and permission to access the active workspace; it never grants access.

## Chart and table

Select clicks, impressions, CTR or position from the existing compact metric
tabs. The graph uses Athena's shared chart styling. Position is inverted, with rank 1 at the top. Discover and Google News
do not provide position or query data. Bing has no daily position; its query and
page tables retain the weekly position it reports. All uses Google's position
and its impression weights while combining clicks and impressions from Google
and Bing.

Choose daily, weekly or monthly chart intervals. Calendar intervals keep partial
edges. Longer daily charts draw a seven-day trend, with raw values available in
tooltips and exports. CTR is recalculated from clicks and impressions. Position
is impression-weighted, including in rolling trends and comparisons.

Top queries and Top pages remain separate, compact tables with share bars and
inline changes. Athena doesn't store search terms or pages: it asks Google and
Bing for them. In a plain view (no filters) the tables load just after the
chart, and your browser keeps a copy until the end of the day (UTC), so
opening the page again shows them at once. Signing out clears that copy.
Additional Countries, Devices, Search appearance and Dates breakdowns are selected in Filters and load independently. Search rows, sort
columns and paginate without another provider call. Export the filtered table or chart as CSV. The files
include the report context and comparison. The hourly view's table shows hours.

## Availability and limits

Unfiltered Google, All and Bing views chart Athena's saved daily totals and
support dates and period comparisons. Saved totals are cached for one minute.
Their search term and page tables are asked of Google and Bing, kept in the
server's memory for a few minutes and in the browser for the day. A filtered
view asks Google for the chart and tables at once. Filtered Google
API responses are cached for five minutes, independently by request so switching
breakdowns reuses the same chart responses. Cache keys include the signed-in
person, workspace, property and a digest of the connection grant. Authorization
is checked before reading any cached result. Identical requests in flight are
shared. Failures are not retained.

Refresh clears this workspace's report cache. Sync now also invalidates it after
a Google or Bing sync. Neither clears the browser's copy of a plain view's
tables, which lasts until the end of the UTC day. Manual entries and imports retain their existing layout
revalidation, which clears the saved-report entries. A scheduled sync can take
up to one minute to appear in a previously cached unfiltered report. Appearance
options are loaded only when requested in the dialog. The current report stays
visible while a new selection loads.
Country, device, query/page matching, search appearance and search type filters
require Google. Applying a Google segment selects the Google view to avoid
mixing it with unfiltered Bing totals.

Search Console retains 16 months (Bing about six). Athena keeps daily totals
beyond that, so an unfiltered chart can show older values where a sync saved
them. Search terms and pages stop at what Google and Bing still hold. A
segmented request outside the provider window asks you to change dates instead of displaying an unfiltered result. Historical
imports retain their original export periods and are displayed separately.

Search Console may omit anonymized queries and rare rows, and chart aggregation
can differ from page or search-appearance aggregation. Athena loads up to 25,000
top rows for each selected breakdown and period. Narrow the filters if the limit
is reached. A row absent from either response is shown as Not returned rather
than asserted to have zero traffic. Missing saved days and unavailable recent
hours stay gaps. A successful finalized API response can omit zero-traffic days.
Preliminary data is labeled and may change.

Custom brand regex filtering is supported. Google's automatic branded-query
classification, multimodal Web subtype and experimental AI filter builder are
not exposed by the documented Search Analytics API and are not replicated here.

Sources: [Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query),
[filtering and comparison](https://support.google.com/webmasters/answer/17011165),
[report configuration](https://support.google.com/webmasters/answer/7576553).
