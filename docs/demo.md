# Product demo

Run `pnpm demo` and open [the demo](http://localhost:3200).
It signs in as Alex Morgan and opens Brightpath, a fictional website with
about 16 months of sample data. Northwind Labs is a second sample workspace.

The demo runs the real app with its own local copy of the D1 database,
separate from the one `pnpm dev` uses. Its database (in `.local/demo/state`)
and generated secrets are kept in `.local/demo`,
which is excluded from Git. Restarting preserves the sample data and your edits.
Stop the demo with Ctrl+C before starting it again.

Pages include Google and Bing search, AI referrals and citations, the content
board and list, audits and page details, indexing,
keyword targets and rankings, competitors, backlinks, annotations, all four
research explorers, saved research, connections, notifications and settings.
The development badge is hidden for screenshots.

Provider credentials are invalid placeholders. View the saved results for
screenshots. Fresh provider searches, live Google filters, refreshes and
index checks need real connections and will fail with these placeholders.
The default workspace has the most complete sample data.

With the demo running, use `pnpm demo:screenshots` to export full-page and
viewport PNGs at twice the resolution of a 1440 × 900 viewport.
Screenshots are exported to `.local/demo/screenshots`.
The capture script uses Google Chrome on macOS. Set `CHROME_PATH` to use a
different installed Chromium browser.
