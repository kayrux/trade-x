# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Trade-X is a full-stack financial market data dashboard portfolio project. A React frontend
(Create React App) is backed by a Node/Express API and PostgreSQL, fed by several external
data sources plus a local Python service.

**`PLAN.md` is the source of truth for the roadmap and full schema DDL.** This file covers
conventions and gotchas — don't duplicate the schema here.

## Commands

### Client (`client/`)

```bash
npm start        # Dev server on port 3000
npm run build    # Production build
npm test         # Run tests (watch mode)
npm test -- --watchAll=false  # Run tests once
```

### Server (`server/`)

```bash
npm start        # node index.js — API on port 4000
```

### Python candle service (`server/python/`)

```bash
pip install -r requirements.txt
uvicorn candle_service:app --port 5001
```

Serves historical OHLCV (yfinance) and YouTube transcripts. The Node server reaches it via
`CANDLE_SERVICE_URL` / `PYTHON_SERVICE_URL`. Candle and transcript features fail gracefully
when it isn't running.

The client, server, and Python service are independent packages — there is no root-level
package.json. Run commands from inside the relevant directory.

## Architecture

```
Finnhub          Python service        Alpha Vantage      YouTube API + Gemini
(quotes,         (yfinance candles,    (commodities)      (videos, picks)
 symbols, news)   transcripts)
    ↓                  ↓                     ↓                   ↓
Node/Express (server/)
    ├── /auth        — register / login / me
    ├── /symbols     — prefix search + quotes
    ├── /candles     — historical OHLCV
    ├── /news        — company + market news
    ├── /picks       — YouTuber picks + performance
    ├── /channels    — pipeline control (mutations are admin-only)
    ├── /watchlists  — per-user lists (every route requires auth)
    ├── /accounts    — investment accounts (TFSA, RRSP, …)
    ├── /trades      — buy/sell executions; each mutation recomputes holdings
    ├── /holdings    — derived positions, read-only
    └── /portfolio   — priced summary, value history, realized gains
    ↓
PostgreSQL
    ├── symbols, symbol_quotes
    ├── symbol_candles, symbol_candle_meta, candle_coverage
    │   (+ symbol_candles_weekly / _monthly VIEWS)
    ├── tracked_channels, videos, picks
    ├── users
    ├── watchlists, watchlist_symbols
    └── accounts, trades, portfolio_holdings, portfolio_value_daily
    ↓
React (client/)
```

## Client Folder Structure

This is **Create React App**, not Vite — the entry points are `src/index.js` and `src/App.js`
(`.js`, not `.jsx`). Components and contexts use `.jsx`.

```
src/
├── pages/              # One folder per route/view, with a co-located .css
│   ├── Home/
│   ├── Symbol/         # SymbolPage.jsx — /symbol/:ticker. Quote, chart, trades, news
│   ├── Portfolio/      # /portfolio — value chart, allocation, accounts list
│   ├── AccountDetails/ # /account-details/:id — one account's holdings + activity
│   ├── PerformanceInsights/ # /portfolio/insights — realized-gains calendar + table
│   ├── YouTuberPicks/  # Picks table, video detail, sync history
│   ├── Auth/           # Login.jsx, Register.jsx, shared Auth.css
│   └── Account/        # /account — the user's profile, not an investment account
├── components/
│   ├── RequireAuth.jsx # Route guard
│   ├── ui/             # CandleChart, TradesPanel, ConfirmDialog, DonutChart, …
│   ├── forms/          # SearchBar
│   └── layouts/        # PageLayout, Navbar, Sidebar (+ WatchlistPanel)
├── hooks/              # useSymbolSearch, useQuote, useCandles, useTrades, …
├── lib/
│   ├── api/            # One file per backend resource; plain fetch, no client lib
│   ├── constants/      # API_BASE_URL, TABLE_PAGE_SIZE, MIC name/currency maps
│   └── utils/          # marketHours.js only — not a grab-bag; think before adding
├── context/            # Theme, Auth, Watchlist, Account, Snackbar, Layout
└── styles/             # variables.css — CSS custom properties, light + dark
```

There is no `/watchlists` page — watchlists live in the Sidebar's `WatchlistPanel`, with
create/rename/delete/reorder in `ui/ManageWatchlistsModal` and add/remove via `ui/WatchlistStar`.
`/dashboard` is a legacy redirect, not a view.

Trades are recorded on the symbol page, not the portfolio pages: `ui/TradesPanel` (add form),
`ui/TradesActivity` (list), `ui/TradeEditModal` (edit). The selected investment account is shared
app-wide through `AccountContext`. For yes/no confirmations use `ui/ConfirmDialog` rather than
`window.confirm` or a one-off modal.

**Conventions:**
- Styling is plain CSS with BEM-ish class names and a co-located `.css` per component. Use
  the custom properties in `styles/variables.css` (`--color-bg-dark`, `--color-accent`,
  `--color-text-muted`, …) — never hardcode colors, or light mode breaks.
- API modules use bare `fetch`, throw on `!res.ok`, and surface the server's `error` field.
- There is no `types/` directory. This is JavaScript, not TypeScript.

## Comments

Applies to all code — client, server, Python, and SQL.

- Default to no comment. Self-explanatory code gets none: don't restate what a name, a
  signature, or an obvious line already says.
- Comment only what the code can't say itself — a non-obvious *why*, an external constraint
  (rate limits, provider quirks), or a workaround that looks wrong without the reason.
- Keep them to one line where possible. No block headers, no section banners, no JSDoc
  unless the shape is genuinely unclear from the code.
- Delete stale comments as you change code; a wrong comment is worse than none.

## Database

Full DDL lives in `PLAN.md`. Two points that aren't obvious from the schema:

- `symbols` syncs daily; `symbol_quotes` refreshes far more often. Separate tables for the
  differing cadence, avoiding sparse NULLs.
- **Only these write `symbol_quotes`**: `GET /symbols/:symbol` (refreshes when the row is older
  than 30s), the `syncQuotes` cron, the picks route's capped opportunistic refresh, and priced
  portfolio reads (`pricedHoldings` → `refreshStaleQuotes`, 60s staleness, max 30 calls per
  request, deduped across concurrent requests). Everything else, including
  `GET /symbols/batch`, reads whatever is stored. A symbol none of these cover keeps a stale
  price *and* a stale `prev_close`, which makes its % change wrong, not just old.
- `syncQuotes` (`*/2 * * * 1-5`) covers **only watchlisted or held symbols** — the full 31k table can't
  fit in Finnhub's 60 calls/min. It no-ops outside the US session and skips rows refreshed in the
  last 90s, so most ticks cost nothing.
- **Weekly and monthly candles are VIEWS**, derived from daily rows. Only `daily` is stored —
  never insert weekly/monthly rows.
- **`symbols.id` is a FIGI, not the ticker**, and ~28 tickers (TEVA, ARB, …) appear on two rows
  with different ids. Any ticker → id lookup needs `DISTINCT ON (symbol) … ORDER BY symbol, id`
  so the same ticker always resolves to the same row — use `resolveSymbolIds` in
  `lib/symbols.js`. Without it, one ticker can land on a watchlist twice under two ids.
- **`portfolio_holdings` is derived — never write it directly.** Write a `trade` and call
  `recomputeHolding()` in the same transaction; it replays the full history (avg-cost) and
  throws `OversellError` (→ `400`, rollback) if a sell would go negative. Trade mutations must
  also call `invalidateAccountValueCache()`, since `portfolio_value_daily` caches past days.
- **Realized gains are re-derived from trades** (`lib/realized.js`), not read from
  `realized_pnl`. Replay each symbol's full history and filter the resulting sell events by
  year — filtering trades first would price every sell against zero cost.
- Portfolio totals add currencies together nominally; there is no FX conversion.

Symbol lookup is a B-tree prefix query — no fuzzy search, no Redis:

```sql
SELECT s.symbol, s.name, q.last_price, q.synced_at
FROM symbols s
LEFT JOIN symbol_quotes q ON q.symbol_id = s.id
WHERE s.symbol LIKE 'AAP%';
```

### Migrations

`server/migrations/*.sql`, applied by `npm run db:setup` (in `server/`), which creates the
database if missing and runs each pending file once, in filename order, recording it in
`schema_migrations`. `000_base_schema.sql` creates the base market-data tables, so an empty
database builds from migrations alone — no dump needed. A database built by hand before the
runner existed has no `schema_migrations`; the runner refuses it until told what's applied
(`-- --baseline` or `-- --baseline=<file>`).

Number each new file with the next unused prefix; `002` was accidentally used twice, so check
before naming. The latest is `010_account_name_optional.sql`, so the next is `011`. Write
statements to be re-runnable (`IF NOT EXISTS`, `ON CONFLICT`). The exception is
`008_accounts.sql`, which drops and recreates `trades` / `portfolio_holdings` — never re-run it
by hand; the runner's tracking is what keeps it to one run.

## Auth

JWT in `localStorage`, sent as `Authorization: Bearer <token>`. Requires `JWT_SECRET` — the
server throws at startup without it.

- `server/src/lib/auth.js` — hashing (bcryptjs), token signing/verifying, and `publicUser()`.
  **Every route returning a user must go through `publicUser()`** so `password_hash` can't leak.
- `server/src/middleware/auth.js` — `attachUser` (global, never rejects), `requireAuth` (401),
  `requireAdmin` (403).
- Reads are public so the app is browsable without an account. Mutating and debug routes on
  `/channels` are `requireAdmin` because each spends YouTube or Gemini quota.
- Registration always creates `is_admin = FALSE`; promote by hand via SQL.
- Client: `useAuth()` from `context/AuthContext`. Admin-only controls render behind `isAdmin`,
  which is cosmetic — the server check is the real boundary. Calls to admin-gated routes must
  use `authFetch` from `lib/api/auth.js`, not bare `fetch`.
- **Per-user resources are not public**: `/watchlists`, `/accounts`, `/trades`, `/holdings` and
  `/portfolio`. Every route is `requireAuth` and scoped to the caller: a row that doesn't exist
  and one owned by someone else both answer `404`, so ids can't be probed. A non-UUID `:id` is
  screened out (`UUID_RE` in `lib/symbols.js`) and treated as not-found rather than reaching
  Postgres and surfacing as a 500. Keep that shape — go through `findOwned()` in
  `routes/watchlists.js` or `findOwnedAccount()` in `lib/accounts.js` for any new `:id` route.
  Trades and holdings carry no `user_id`; ownership runs through `accounts.user_id`.

## Development Phases

Phases 1–4 (core, charts, YouTuber Picks, users) and Phase 6 (trades) are complete. See
`PLAN.md`. Order from here: finish Phase 5, then Phase 7 (Notes), then Phase 8 (Groups & Posts).

"Account" means an **investment account** (TFSA, RRSP, …). The person is a **user**; the
`/account` page is their profile and is due to become `/profile`. See `GLOSSARY.md`.

**Phase 5 is done except sharing.**

- Watchlists — **done**, end to end (`006_watchlists.sql`, `/watchlists`, sidebar + modal).
- Portfolio holdings and views — **done**, delivered through Phase 6's trades: holdings are
  derived from trades, shown on `/portfolio` and `/account-details/:id`.
- Sharing — **not started; behavior decided, DDL not.** A share is view-only access to one
  investment account or one watchlist, given to a named user (exact username), the public
  (any signed-in user — `watchlists.is_public`), or later a group. **There are no share links
  and no tokens**, and no roles. Keep the 404 rule from Auth: a user without a grant gets the
  same `404` as for a missing row. Sharing never makes anything visible to logged-out visitors.

**Phase 7 (Notes)** — private journal entries and pages, `$TICKER`-tagged. Never visible
through a share. **Phase 8 (Groups & Posts)** is outlined only.

## External APIs

| Source | Limits & notes |
| ------ | -------------- |
| Finnhub | 60 calls/min. Symbol list daily; quotes every 2 min for watchlisted and held symbols during market hours, capped at 40 per run. Schema at `finnhub-schema.json` |
| Alpha Vantage | **25 requests/day** — startup sync is freshness-guarded. Schema at `alphavantage-schema.json`. Commodities namespaced `AV:*` to avoid colliding with real tickers (WTI, GOLD are live NYSE symbols) |
| yfinance | Via the Python service. No key, no hard limit |
| YouTube Data API | Quota-limited — the admin gate exists partly to protect it |
| Gemini | Quota-limited. Used for pick extraction from transcripts |

All providers are personal use only — no redistribution or commercial use; data must be
deleted if a subscription ends.

## Restrictions

- Never access `.env` files directly. This applies to you and to any subagents you spawn —
  always include this restriction explicitly in subagent prompts.
- To find required environment variable names, grep source files for `process.env.`
  references instead of reading `.env`.

## Subagents

When spawning agents via the Agent tool, explicitly include all restrictions from this file in
the subagent prompt. Subagents start fresh and do not inherit the parent conversation's context.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `kayrux/trade-x`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, created as needed. See `docs/agents/domain.md`.
