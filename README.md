# octa

Your fast, keyboard-first second brain: notebooks, daily review, habits, and a BYOK AI agent — in local mode or backed by Supabase + remote MCP.

- ⚡ **Start in seconds** — Clone and run `pnpm dev`: with no `.env`, it automatically runs in local mode (`localStorage`), ready to use.
- ⌨️ **Built for the keyboard** — Tiptap editor (`/` menu, blocks, LaTeX math), `⌘K` to jump anywhere, and a one-note-at-a-time review queue.
- 🤖 **BYOK AI + remote MCP** — In-browser AI chat with your own API key, plus a remote MCP server (OAuth 2.1 + RLS) to use your notes and habits from Claude Code, Cursor, or Claude Desktop.

## Install

Prerequisites: Node.js 24+ and `pnpm` (`^11.5.0`; Deno 2 only if running the Edge Function checks).

```bash
git clone https://github.com/acbcdev/octa.git && cd octa && pnpm install
```

## Quick start

```bash
pnpm dev
```

Starts the app in local mode (no account or network required). To use **Supabase** (sync + Auth + remote MCP), copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`:

```bash
cp .env.example .env
```

> Never put `SUPABASE_SERVICE_ROLE_KEY` or other service secrets in the `.env` file read by Vite.

### Useful commands

```bash
pnpm typecheck      # tsc -b
pnpm test           # unit tests (bun test)
pnpm sim            # simulates days of use without a screen, with seeds (docs/testing-mode.md)
pnpm lint           # oxlint --deny-warnings
pnpm format:check   # formatting check (oxfmt src scripts e2e)
pnpm build          # typecheck + production build
pnpm check:mcp      # remote MCP typecheck + tests (Deno 2)
```

## Install the remote MCP

The remote MCP server runs as a Supabase Edge Function (`supabase/functions/mcp`, Streamable HTTP + OAuth 2.1 + RLS) and exposes 11 tools for your notes, notebooks, habits, and investments (`get_overview`, `find_notes`, `read_note`, `get_habits`, `get_portfolio`, `get_company`, `create`, `update`, `delete`, `log_habit_day`, `import_operations`). Stock prices and anything derived from them are not exposed, per Alpaca's market data terms.

### Claude Code

```bash
claude mcp add --transport http octa https://octa.acbc.dev/mcp
```

Then run `/mcp` inside Claude Code to complete the OAuth authorization flow at `/oauth/consent`.

### Cursor

In `.cursor/mcp.json` (or Settings → MCP → Add new global MCP server):

```json
{
  "mcpServers": {
    "octa": {
      "url": "https://octa.acbc.dev/mcp"
    }
  }
}
```

### Claude Desktop

In **Settings → Connectors → Add custom connector**, paste:

```text
https://octa.acbc.dev/mcp
```

If your version only supports local `stdio` servers, use the bridge:

```bash
pnpm dlx mcp-remote https://octa.acbc.dev/mcp
```

### Deploy the MCP Edge Function

```bash
pnpm exec supabase functions deploy mcp --no-verify-jwt
```

The `--no-verify-jwt` flag is required so RFC 9728 discovery, `OPTIONS` CORS preflight, and `401` responses with `WWW-Authenticate` reach the function (which validates each Bearer JWT internally). To revoke connected clients, go to **Ajustes → Conexiones MCP** in octa.

### Deploy the market Edge Function

`market` brings stock and crypto prices and each company's annual results for Inversiones ([ADR 0033](./docs/adr/0033-edge-function-market.md)). Apply the database migrations first, set the `ALPACA_KEY_ID`, `ALPACA_SECRET_KEY` and `SEC_USER_AGENT` secrets, then:

```bash
pnpm market:deploy
```

`SEC_USER_AGENT` is the User-Agent sent to SEC EDGAR, which requires a name and a contact email in it ([SEC developer resources](https://www.sec.gov/about/developer-resources)). Without it, stocks get no fair value.

> Supabase Dashboard OAuth 2.1 checklist and external skill (`SKILL.md`): see [`skills/octa-mcp/README.md`](./skills/octa-mcp/README.md) (Spanish).

## Docs

Most internal docs are currently written in Spanish:

- [`CONTEXT.md`](./CONTEXT.md) — domain glossary, stack, and architecture.
- [`skills/octa-mcp/README.md`](./skills/octa-mcp/README.md) — full remote MCP, OAuth 2.1, and client setup guide.
- [`skills/octa-mcp/SKILL.md`](./skills/octa-mcp/SKILL.md) — external Agent Skill for safely using the 11 tools.
- [`supabase/functions/mcp/README.md`](./supabase/functions/mcp/README.md) — Edge Function architecture and local verification.
- [`docs/adr/0030-mcp-remoto-oauth-supabase.md`](./docs/adr/0030-mcp-remoto-oauth-supabase.md) — remote MCP decision record.
- [`docs/testing-mode.md`](./docs/testing-mode.md) — testing mode for agents: direct links to states, seeds, controllable clock, and headless runs.
- [`docs/ui-principles.md`](./docs/ui-principles.md) and [`docs/design-system.md`](./docs/design-system.md) — design system and UI principles.

## License

ISC
