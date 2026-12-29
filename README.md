# Athena

[![Checks](https://github.com/MadushanKavisekara/athena/actions/workflows/ci.yml/badge.svg)](https://github.com/MadushanKavisekara/athena/actions/workflows/ci.yml)
[![Licence: AGPL v3](https://img.shields.io/badge/licence-AGPL--3.0-blue.svg)](LICENSE)

**Open-source dashboard for SEO & AI search**

Athena brings Google and Bing search performance, visits and citations from AI
assistants, and the day-to-day SEO work into one place, for people running
their own websites.

Use it free at [app.athenaco.site](https://app.athenaco.site), or run your own
copy on Cloudflare (Workers Paid, $5 a month). Each website gets a private workspace.

![The Overview page: search clicks, impressions, CTR, position, AI sessions and traffic by channel](docs/screenshots/overview.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/organic.png" alt="Organic Search: performance over time and top queries, with an All, Google and Bing switch"><br><sub><b>Organic Search</b>: Google and Bing together, with top queries</sub></td>
    <td width="50%"><img src="docs/screenshots/ai-search.png" alt="AI Search: sessions from ChatGPT, Perplexity, Gemini, Claude, Copilot and Grok"><br><sub><b>AI Search</b>: visits from each AI assistant, and which ones cite you</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/content.png" alt="Content: the writing board with Planned, Research, Writing, Review and Published columns"><br><sub><b>Content</b>: the writing board</sub></td>
    <td width="50%"><img src="docs/screenshots/keywords.png" alt="Keywords: target keywords with position, Google AI Overview status and blog progress"><br><sub><b>Keywords</b>: targets, rankings and Google AI Overviews</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/ai-visibility.png" alt="AI Visibility: AI answers mentioning a domain, by platform, with the questions behind them"><br><sub><b>AI Visibility</b>: how AI answers talk about a site</sub></td>
    <td width="50%"></td>
  </tr>
</table>

<sub>Screenshots use sample data, not a real site.</sub>

## What you can do

- Track Google and Bing search performance, top queries and pages.
- See visits referred by AI assistants, check whether ChatGPT, Claude, Gemini
  and Perplexity cite your site (weekly if you like), and whether Google's AI
  Overviews do.
- Plan content on a writing board and follow keyword rankings.
- Run site audits and check whether pages are indexed.
- Compare competitors and track backlinks.
- Connect your DataForSEO account and explore saved keyword, competitor,
  backlink and SERP research, with the price shown before each search.
- Connect Google Analytics or PostHog to see visits from search and AI assistants.
- With PostHog, see visitors, what they read before they act, recordings of
  their visits, and the bookings, orders, sales, calls, sign-ups or leads your
  website is there for.
- Add notes to the charts to explain changes.
- Connect Claude, ChatGPT, Cursor and other AI agents, and ask them about your
  numbers. You choose which websites each one sees and whether it can add
  keywords, blog ideas and notes. See [AI agents](docs/ai-agents.md).
- Invite people to a website, choose which pages they see and whether they can
  edit, or share a read-only Overview link.

Data can come from connected accounts, CSV uploads or manual entry.
See the [app guide](docs/using-athena.md) for details.

## Run locally

Copy [`.env.example`](.env.example) to `.env.local` and fill in fresh secrets
using the [self-hosting guide](docs/self-hosting.md). Then run:

```bash
pnpm install
pnpm db:migrate:local
DATABASE=local pnpm db:bootstrap your-google-email@example.com
pnpm dev
```

Open http://localhost:3000, sign in and create your first workspace. Sample data
is optional. Users can only access their own workspaces. The installation owner
decides who can sign up in Settings, People and sign-up. See
[sign-up and access](docs/sign-up-and-access.md).

You need Node.js 22.15 or later and pnpm 10. The app runs locally on a copy
of its Cloudflare D1 database, so no database server or Cloudflare account is
needed to try it. Tests use a fresh in-memory database of their own.

For product screenshots, run `pnpm demo` to open the app with fictional data
at http://localhost:3200. See the [demo guide](docs/demo.md).

## Documentation

- [Local development](docs/development.md): setup, migrations, commands and tests.
- [Data integrations](docs/integrations.md): Google, PostHog, Bing and DataForSEO connections.
- [AI agents](docs/ai-agents.md): the MCP server, its tools and how agents sign in.
- [Deployment](docs/deployment.md): Cloudflare Workers, D1, the morning jobs and production settings.
- [Architecture](docs/architecture.md): the data model and repository layout.
- [Self-hosting](docs/self-hosting.md): run your own copy from scratch.

## Contributing

Bug reports, ideas and pull requests are welcome. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first; the project's code rules are in
[AGENTS.md](AGENTS.md). Report security problems privately as described in
[SECURITY.md](SECURITY.md).

## Licence

Athena is free software under the [GNU Affero General Public License v3.0](LICENSE).
You can use, change and self-host it. If you run a changed copy for other
people over a network, you must offer them its source code too; point the
**Source code** link in the account menu at your repository.
Parts of the interface are adapted from Tremor Raw; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
