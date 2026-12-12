# Product demo

Run `pnpm demo` and open [the demo](http://localhost:3200).
It signs in as Alex Morgan and opens Brightpath, a fictional website with
about 16 months of sample data. Northwind Labs is a second sample workspace.

The demo runs the real app with a separate local Postgres database.
Its database and generated secrets are kept in `.local/demo`,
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

## Copying the sample site into another installation

`pnpm sample:copy` copies the Brightpath workspace from a local sample
database (`--from demo` is the demo's own, while it runs) into the database in `DIRECT_URL` (or `DATABASE_URL`), owned by a
person who is already on that installation's People list:

```bash
pnpm sample:copy --from demo --owner you@example.com
```

It runs as a dry run and saves nothing until you add `--write`. The copy is
marked as a sample: the morning schedule skips it, and its update, audit and
index check buttons explain that it is a sample instead of running. Its
placeholder connection secrets, Google tokens and notifications are left
behind. The sample data stops on the day it was seeded, so seed a fresh
database first for current dates.
