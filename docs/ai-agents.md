# AI agents

[Back to the README](../README.md)

Athena has an [MCP](https://modelcontextprotocol.io) server, so Claude, ChatGPT,
Claude Code, Cursor and other AI apps can answer questions from its numbers.

## Connecting one

Open **Settings, AI agents**, copy the address (`https://<your Athena>/mcp`) and
add it to your AI app; the page has the steps for the common ones. The app opens
Athena, where you sign in and choose:

- **Can view** or **Can edit**. Editing means adding keywords, blog ideas and
  chart notes. An agent can never change or delete anything, or spend your
  DataForSEO balance.
- **Every website** or only some.

The same page lists the agents you connected. Change or disconnect one at any
time; it takes effect on its next request. Disconnecting keeps what it added.

An agent acts as you, so it never sees more than you do. In a website someone
shared with you, it gets only the pages they shared. Settings, connected
accounts, visitors and recordings are never available to agents.

## Tools

| Tool | What it answers |
| --- | --- |
| `list_websites` | The websites the agent may open, and which tools work on each |
| `get_performance` | Clicks, impressions, CTR, position, Bing clicks and visits against an earlier period, with an optional trend |
| `get_search_terms` | Searches or pages, with the biggest gains and losses |
| `get_ai_search` | Visits from AI assistants, and whether they cite the website |
| `list_keywords` | Target keywords with position, volume and the blog planned for each |
| `list_content` | The writing board |
| `get_audit` | Open problems from the latest audit, with fixes |
| `get_indexing` | Pages missing from Google, and why |
| `get_competitors` | Competitors and keyword gaps |
| `get_backlinks` | Backlink totals over time |
| `list_notes` | Chart notes |
| `add_keywords`, `add_blog`, `add_note` | Only for agents that can edit |

Figures Athena doesn't have are left out or counted in `missing_days`, never
returned as zero. Each connection can make 120 requests a minute.

## How it works

- `src/routes/mcp.ts` is the address, `src/server/agents/mcp.ts` checks the key
  and `src/server/agents/tools.ts` holds the tools. It uses the official MCP
  library and keeps nothing between requests.
- Sign-in follows the MCP authorization rules (OAuth 2.1 with PKCE):
  `/.well-known/oauth-protected-resource` and
  `/.well-known/oauth-authorization-server` describe it, `/oauth/authorize` is
  the approval page and `/oauth/token` hands out keys.
- An app identifies itself with a client ID metadata document, or registers at
  `/oauth/register`. Registrations aren't stored: the id carries the details,
  signed with `OAUTH_TOKEN_ENCRYPTION_KEY`, so changing that key ends them.
- `agent_connections` has one row per approval, `agent_tokens` its keys, as
  hashes. A key works for an hour and renews for 90 days. A renewal key used
  twice, more than a minute apart, ends the connection.
- An app's name is only what it calls itself, so the approval page warns about
  any return address that isn't a well-known app's or on the person's own
  computer (`returnPlace()` in `src/lib/agents/clients.ts`).

`APP_URL` must be the address people use, since apps are told to come back to
it. Claude and ChatGPT connect from their own servers, so they can't reach a
copy on `localhost`; Claude Code and Cursor can.
