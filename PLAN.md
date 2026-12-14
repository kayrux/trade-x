# Trade X — Project Plan

> **Note:** This is a living document. Update it as architectural decisions are made and the project progresses.

---

## Overview

A personal full-stack portfolio project that pulls financial market data from several providers and serves it via a React frontend. The primary goal is to demonstrate full-stack and data pipeline skills to recruiters.

---

## Data Sources

| Source | Used for | Notes |
| ------ | -------- | ----- |
| **Finnhub** | US symbol list, live quotes, company & market news | Free tier, 60 calls/min. Personal use only — no redistribution, no commercial use. |
| **Python candle service** (yfinance) | Historical daily OHLCV | A local FastAPI service (`server/python/candle_service.py`) reached via `CANDLE_SERVICE_URL`. Node never calls yfinance directly. |
| **Alpha Vantage** | Commodity prices (Gold, Silver, WTI, Brent) | Free tier, 25 requests/day — startup sync is freshness-guarded to avoid burning it. |
| **YouTube Data API** | Channel uploads discovery, video metadata | Used by the YouTuber Picks pipeline. |
| **Google Gemini** | Extracting stock picks from video transcripts | Used by the YouTuber Picks pipeline. |

> **Historical note:** Candles were originally sourced from EODHD. That has been replaced by the Python/yfinance service. Legacy rows are still tagged `source = 'eodhd'` in `symbol_candles`.

---

## Architecture Overview

```
Finnhub API          Python candle service     Alpha Vantage      YouTube API + Gemini
(quotes, symbols,    (yfinance, daily OHLCV)   (commodities)      (videos, transcripts, picks)
 news)
    ↓ scheduled           ↓ on-demand gap-fill      ↓ daily             ↓ hourly
Backend (Node/Express)
    ├── /symbols     — prefix search + quotes          ← Phase 1
    ├── /candles     — historical OHLCV                ← Phase 2
    ├── /news        — company + market news           ← Phase 2
    ├── /picks       — YouTuber picks + performance    ← Phase 3
    ├── /channels    — pipeline control & sync history ← Phase 3
    ├── /auth        — register / login / me           ← Phase 4
    ├── /watchlists  — per-user lists                  ← Phase 5
    ├── /accounts    — investment accounts             ← Phase 6
    ├── /trades      — buy/sell executions             ← Phase 6
    ├── /holdings    — derived positions               ← Phase 6
    └── /portfolio   — priced summary, value history,
                       realized gains                  ← Phase 5/6
    ↓
Postgres
    ├── symbols, symbol_quotes                         ← Phase 1
    ├── symbol_candles, symbol_candle_meta,
    │   candle_coverage, + weekly/monthly views        ← Phase 2
    ├── tracked_channels, videos, picks                ← Phase 3
    ├── users                                          ← Phase 4
    ├── watchlists, watchlist_symbols                  ← Phase 5
    └── accounts, trades, portfolio_holdings,
        portfolio_value_daily                          ← Phase 6
    ↓
REST API
    ↓
React Frontend
    ├── Symbol lookup & live price      ← Phase 1
    ├── Historical OHLCV charts         ← Phase 2
    ├── YouTuber Picks views            ← Phase 3
    ├── Auth + account page             ← Phase 4
    ├── Watchlist sidebar               ← Phase 5
    └── Portfolio, Account Details,
        Insights, symbol-page trading   ← Phase 5/6
```

---

## Key Architectural Decisions

| Decision | Choice | Reason |
| -------- | ------ | ------ |
| Live data source | Finnhub free tier | Sufficient for personal/portfolio use |
| Historical data | Python service wrapping yfinance | No API key, no rate-limit ceiling, supports 10-year backfill |
| Weekly/monthly candles | Postgres **views** over daily rows | Derived, never stored — no duplicate data to keep in sync |
| Local data caching | Postgres | Avoids burning API rate limits on every frontend request |
| Symbol search | `LIKE 'AAP%'` + B-tree index | Prefix-only search, no fuzzy needed |
| Candle sync | On-demand gap-fill (`candle_coverage`) | Pre-syncing 10k symbols is impractical; most are never viewed |
| Commodities | Alpha Vantage, namespaced `AV:*` | Avoids collision with real tickers (WTI, GOLD are live NYSE symbols) |
| Cache layer | None (no Redis) | Symbol list is small (~10k rows), Postgres is fast enough |
| Chart library | TradingView Lightweight Charts | Performant, purpose-built for financial charts |
| Auth | JWT in `localStorage`, `Bearer` header | Simplest to build and debug; works when client and API are on different hosts |
| Holdings | Derived from trades by full replay (avg-cost), never written directly | Edits, deletes and back-dated trades all stay correct |
| Value history | Lazily-filled per-day cache, today computed live | Past closes are immutable; no nightly job to maintain |
| Multi-currency | Summed nominally, no FX | Personal-scale simplification; each position is correct in its own currency |
| Sharing | View-only grants to named users, groups or the public (signed-in users only); no links, no roles | No token to leak or rotate; anyone without a grant gets the same `404` as a missing row |
| Stock splits | Not adjusted — trades keep their as-entered share count and price | Known limitation; a fix can apply split ratios during the holdings replay without changing stored trades |
| Redistribution | None | Keeps the project within every provider's personal ToS |

---

## Development Phases

Complete each phase before moving to the next.

### Phase 1 — Core ✅ Complete

- [x] Sync pipeline for US exchange symbols
- [x] Scheduled background jobs for quote refresh
- [x] Symbol lookup (prefix search)
- [x] Last traded price display

### Phase 2 — Historical Charts ✅ Complete

- [x] `symbol_candles` + `symbol_candle_meta` DB tables
- [x] `candle_coverage` table driving on-demand gap-fill
- [x] Python/yfinance candle service with 10-year backfill
- [x] `GET /candles/:symbol` with `resolution` and `range` params
- [x] Derived `symbol_candles_weekly` / `symbol_candles_monthly` views
- [x] TradingView Lightweight Charts integration
- [x] Resolution switcher (daily / weekly / monthly)
- [x] Company and market news (`/news`)
- [x] Market snapshot with Alpha Vantage commodities

### Phase 3 — YouTuber Picks ✅ Complete

- [x] Tracked channels with hourly upload discovery
- [x] Transcript fetching via the Python service
- [x] Gemini-based pick extraction (ticker, sentiment, conviction, price target)
- [x] Symbol resolution against the `symbols` table
- [x] `price_at_mention` backfill from historical candles
- [x] Performance tracking (% since mention) with opportunistic quote refresh
- [x] Per-video detail page and sync history page, both paginated

### Phase 4 — Users ✅ Complete

Users come **before** watchlists and portfolios: those, and the trade tracking planned
later, are all per-user data. Building them against a global schema would mean a painful
`user_id` backfill afterwards. Users first means every one of those tables is born owned.

- [x] `users` table (email, username, bcrypt password hash, `is_admin`)
- [x] `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- [x] JWT signing/verification + `attachUser` / `requireAuth` / `requireAdmin` middleware
- [x] Lock down pipeline mutations in `/channels` behind `requireAdmin`
- [x] `AuthContext` on the client, token persisted in `localStorage`
- [x] `/login`, `/register`, `/account` pages
- [x] Navbar account menu
- [x] Hide admin-only pipeline controls in the Picks UI for non-admins

See [Users — Phase 4 Detail](#users--phase-4-detail) below.

### Phase 5 — Watchlists & Portfolios ← **Current focus**

- [x] Watchlist creation and management
- [x] Portfolio holdings (quantity, average cost) — delivered via Phase 6 trades, which
      maintain `portfolio_holdings` (now also tracking realized P&L)
- [x] Portfolio views — `/portfolio` (total value chart + per-account "Investing" list) and
      `/account-details/:id` (account value chart + priced holdings table), on the `/portfolio/*`
      routes and the `portfolio_value_daily` history cache
- [ ] Sharing — view-only, revocable, no links, no roles. One share covers one investment
      account or one watchlist; sharing a whole portfolio means sharing each account
  - [ ] Audiences: named users (exact username match) and the public (any signed-in user);
        groups join as an audience in Phase 8
  - [ ] "People with access" on each account and watchlist, with revoke (takes effect immediately)
  - [ ] "Shared with me" sidebar section; a recipient can leave a share. No accept step
  - [ ] Viewers see the full read-only view: holdings, value history, trades, realized gains
  - [ ] Per-share "show trade notes" toggle, off by default
  - [ ] `/u/:username` profile page listing that user's public shares
  - [ ] Rename `/account` → `/profile` ("account" means investment account only)

### Phase 6 — Trades & Activity ✅ Complete

- [x] Trade tracking on top of user accounts — dated buy/sell executions that pin the symbol's
      chart (buy/sell markers) and roll up into `portfolio_holdings`
- [x] Portfolio value over time — market value reconstructed from trades × daily closes, cached
      per (account, day) in `portfolio_value_daily`, recomputed live for today
- [x] Multiple investment accounts per user (TFSA, RRSP, …); nickname optional, falls back to type
- [x] Realized gains — per-sell events re-derived from trades, grouped by ticker / day / month /
      year; `/portfolio/insights` page with a realized-gains calendar and per-ticker table
- [x] Allocation donut on Portfolio and Account Details (holdings merged by ticker)
- [x] Account activity — trade history rail + full activity modal on Account Details
- [x] Held positions stay priced — `syncQuotes` covers held symbols as well as watchlisted ones,
      and priced portfolio reads refresh stale quotes on demand
- [x] Symbol page trading — sticky trade panel (price defaults to the live quote, Reset button),
      per-account holdings card, trade activity list, edit-in-modal, and confirmation dialogs
      before recording a trade or deleting one

### Phase 7 — Notes

A private place to think about investing, separate from any one trade. Two forms:

- [ ] Journal entries — dated Markdown entries (e.g. notes on a video you watched); editable,
      date can be changed, optional source link
- [ ] Pages — living Markdown documents for points you want kept in view (e.g. investing rules)
- [ ] Pinned pages shown in the sidebar
- [ ] `$TICKER` tags link entries and pages to symbols; the symbol page lists "Your notes"
- [ ] Private to the author — never visible through a share

### Phase 8 — Groups & Posts

A private, Discord-style circle of users who discuss investing together. Not yet designed.

- [ ] Groups — create, invite members, leave
- [ ] Posts — what members say to a group; can point to a symbol, trade or account.
      Separate from journal entries and pages, which stay private
- [ ] Groups as a sharing audience

---

## Database Schema

> **Migration convention:** migrations live in `server/migrations/` and are applied by hand
> (`psql $DATABASE_URL -f <file>`) — there is no runner. Number each file with the **next
> unused** prefix. Note that `002` was accidentally used twice (`002_commodities.sql` and
> `002_youtuber_picks.sql`); don't repeat that. The latest is `010_account_name_optional.sql`,
> so the next is `011`.

### Phase 1 — Core Tables

```sql
CREATE TABLE symbols (
    id          VARCHAR PRIMARY KEY,  -- Finnhub unique key
    symbol      VARCHAR NOT NULL,     -- e.g. AAPL
    name        VARCHAR,              -- e.g. Apple Inc.
    exchange    VARCHAR,              -- e.g. NASDAQ
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE TABLE symbol_quotes (
    symbol_id   VARCHAR PRIMARY KEY REFERENCES symbols(id),
    last_price  DECIMAL,
    open        DECIMAL,
    high        DECIMAL,
    low         DECIMAL,
    volume      BIGINT,
    synced_at   TIMESTAMP
);
```

> **Why two tables?** Different sync frequencies, avoids sparse NULL columns, and keeps queries clean.

Commodity symbols are seeded into `symbols` with an `AV:` prefix and `exchange = 'COMMODITY'`
(see `002_commodities.sql`). Their prices land in `symbol_candles` as flat OHLC rows with
`source = 'alphavantage'`.

### Phase 2 — Historical Candles

```sql
CREATE TABLE symbol_candles (
    id             BIGSERIAL     PRIMARY KEY,
    symbol_id      VARCHAR       NOT NULL REFERENCES symbols(id) ON DELETE CASCADE,
    resolution     VARCHAR(10)   NOT NULL,   -- 'daily' | '1h'  (weekly/monthly are views)
    ts             TIMESTAMPTZ   NOT NULL,   -- candle open time, UTC
    open           DECIMAL(18,6) NOT NULL,
    high           DECIMAL(18,6) NOT NULL,
    low            DECIMAL(18,6) NOT NULL,
    close          DECIMAL(18,6) NOT NULL,
    adjusted_close DECIMAL(18,6),
    volume         BIGINT        NOT NULL DEFAULT 0,
    source         VARCHAR       NOT NULL DEFAULT 'eodhd',  -- eodhd | yfinance | alphavantage
    synced_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT symbol_candles_unique UNIQUE (symbol_id, resolution, ts)
);

CREATE INDEX idx_symbol_candles_lookup
    ON symbol_candles (symbol_id, resolution, ts DESC);

-- Drives on-demand gap-fill: one row per symbol
CREATE TABLE candle_coverage (
    symbol_id       VARCHAR     PRIMARY KEY REFERENCES symbols(id),
    earliest_ts     TIMESTAMPTZ,
    latest_ts       TIMESTAMPTZ,
    target_start    TIMESTAMPTZ NOT NULL DEFAULT NOW() - INTERVAL '10 years',
    backfill_done   BOOLEAN     NOT NULL DEFAULT FALSE,
    last_checked_at TIMESTAMPTZ
);
```

`symbol_candles_weekly` and `symbol_candles_monthly` are **views** aggregating the daily
rows (first open, last close, max high, min low, summed volume). See `001_candle_backfill.sql`.

### Phase 3 — YouTuber Picks

`tracked_channels`, `videos`, `picks` — full DDL in `server/migrations/002_youtuber_picks.sql`.
This data is **global**, not per-user; accounts do not change that.

### Phase 4 — Users

```sql
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR UNIQUE NOT NULL,
    username      VARCHAR UNIQUE NOT NULL,
    password_hash VARCHAR NOT NULL,
    display_name  VARCHAR,
    avatar        VARCHAR,           -- profile avatar key (migration 005); NULL renders the default
    is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMP DEFAULT NOW()
);

-- Case-insensitive lookup for login and username uniqueness
CREATE UNIQUE INDEX idx_users_email_lower    ON users (LOWER(email));
CREATE UNIQUE INDEX idx_users_username_lower ON users (LOWER(username));
```

Registration always creates `is_admin = FALSE`. There is no self-serve promotion route —
this is a single-operator project. Promote your own account once, by hand:

```sql
UPDATE users SET is_admin = TRUE WHERE LOWER(email) = 'you@example.com';
```

### Phase 5 — Watchlists & Portfolios

```sql
CREATE TABLE watchlists (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       VARCHAR NOT NULL,
    is_public  BOOLEAN NOT NULL DEFAULT FALSE,  -- the public audience: visible to every signed-in user
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_watchlists_user ON watchlists (user_id, created_at);
CREATE UNIQUE INDEX idx_watchlists_user_name_lower ON watchlists (user_id, LOWER(name));

-- position is the drag-and-drop display order (0-based); added_at alone can't
-- express a move. Deliberately not unique per watchlist — a reorder renumbers
-- several rows in one statement.
CREATE TABLE watchlist_symbols (
    watchlist_id UUID    NOT NULL REFERENCES watchlists(id) ON DELETE CASCADE,
    symbol_id    VARCHAR NOT NULL REFERENCES symbols(id)    ON DELETE CASCADE,
    position     INTEGER NOT NULL,
    added_at     TIMESTAMP DEFAULT NOW(),
    PRIMARY KEY (watchlist_id, symbol_id)
);

CREATE INDEX idx_watchlist_symbols_order ON watchlist_symbols (watchlist_id, position);

> `portfolio_holdings` was reshaped in Phase 6 to hang off an account, not the user — see below.
```

> **Sharing DDL — to be designed.** Open question: one `shares` table covering accounts and
> watchlists, or one table per resource.

### Phase 6 — Investment Accounts, Trades & Holdings

A user holds securities across multiple **investment accounts** (TFSA, RRSP, Margin, …), and the
same symbol can sit in more than one with a different cost basis. So trades and holdings hang off
an `account`, not the user directly; **ownership is normalized through `accounts.user_id`** (the
child tables carry no `user_id`). Each trade anchors a chart marker and feeds the per-account
`portfolio_holdings` recompute. Full DDL in `008_accounts.sql`.

> **Migration history:** `007_trades.sql` first created `trades` / `portfolio_holdings` keyed by
> `user_id`. `008_accounts.sql` **drops and recreates** both under `accounts` — it is not safe to
> re-run once real trades exist. `010_account_name_optional.sql` makes `accounts.name` nullable.

```sql
CREATE TABLE accounts (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       VARCHAR,            -- optional nickname (010); UI falls back to type
    type       VARCHAR,            -- TFSA | RRSP | Margin | Cash | … (label only)
    created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_accounts_user ON accounts (user_id, created_at);
-- NULL names are distinct, so several unnamed accounts are allowed.
-- "name or type must be present" is enforced in the route, not the schema.
CREATE UNIQUE INDEX idx_accounts_user_name_lower ON accounts (user_id, LOWER(name));

CREATE TABLE trades (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    symbol_id  VARCHAR NOT NULL REFERENCES symbols(id)  ON DELETE CASCADE,
    side       VARCHAR NOT NULL CHECK (side IN ('buy', 'sell')),
    quantity   DECIMAL(18,6) NOT NULL CHECK (quantity > 0),
    price      DECIMAL(18,6) NOT NULL CHECK (price >= 0),  -- per share, in `currency`
    currency   VARCHAR(3) NOT NULL,                        -- ISO 4217, e.g. USD / CAD
    traded_at  TIMESTAMPTZ NOT NULL,                       -- anchors the chart marker
    note       VARCHAR(280),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_trades_account_symbol ON trades (account_id, symbol_id, traded_at);

-- Maintained aggregate, one row per (account, symbol); recomputed from the trade
-- history on every mutation. currency is copied from the account's trades.
CREATE TABLE portfolio_holdings (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id   UUID    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    symbol_id    VARCHAR NOT NULL REFERENCES symbols(id)  ON DELETE CASCADE,
    quantity     DECIMAL(18,6) NOT NULL DEFAULT 0,
    avg_cost     DECIMAL(18,6),
    realized_pnl DECIMAL(18,6) NOT NULL DEFAULT 0,
    currency     VARCHAR(3),
    updated_at   TIMESTAMP DEFAULT NOW(),
    UNIQUE (account_id, symbol_id)
);
```

> **Holdings are derived, not authored.** Never `INSERT`/`UPDATE` `portfolio_holdings` directly —
> write a `trade` and let `recomputeHolding(client, accountId, symbolId)` rewrite the row. It
> replays the whole history (avg-cost method), so edits, deletes, and out-of-order `traded_at`
> all stay correct. The book is long-only: a replay whose running quantity would go negative
> throws `OversellError`, which the route turns into a `400` and the transaction rolls back.

**Portfolio value history** (`009_portfolio_value.sql`) caches one market-value snapshot per
(account, day) so the Portfolio and Account Details charts can plot value over time cheaply.

```sql
CREATE TABLE portfolio_value_daily (
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    date       DATE NOT NULL,
    value      DECIMAL(18,2) NOT NULL,   -- market value of open positions at that day's close
    PRIMARY KEY (account_id, date)
);
```

> **Filled lazily, on read; today is never stored.** A history request finds the past trading
> days it's missing, computes them from the trade history × daily candle closes
> (`value(D) = Σ sharesHeld(D) × close(D)`), and inserts them — see `lib/portfolioValue.js`. Past
> days are immutable once closed, so later reads just fetch. **Today** is recomputed live from
> `symbol_quotes` (candle-close fallback) on every read, since it keeps moving. A trade mutation
> clears the account's cached rows (`invalidateAccountValueCache`) because an edit/delete changes
> history retroactively; they recompute on the next read. Values are **summed nominally across
> currencies** — no FX conversion (same simplification the holdings UI makes).

**Realized gains** have no table of their own. `portfolio_holdings.realized_pnl` is an undated
lifetime scalar, so `lib/realized.js` replays each symbol's **full** trade history and emits one
dated event per sell; every realized view is a grouping of those events. Filter the events by
year, never the trades — a year-filtered replay would treat every sell as a sale of zero-cost
shares.

**Pricing held positions.** Priced portfolio reads (`pricedHoldings`) refresh any holding whose
quote is older than 60s before pricing it, capped at 30 Finnhub calls per request and deduped
across concurrent requests (`refreshStaleQuotes` in `lib/quotes.js`). The `syncQuotes` cron also
covers every symbol with a non-zero holding, alongside watchlisted ones.

### Phase 7 — Notes

> **DDL to be designed** — journal entries, pages, and their `$TICKER` symbol tags.

---

## API Endpoints

### Phase 1 — Symbols

| Method | Path | Auth | Description |
| ------ | ---- | ---- | ----------- |
| GET | `/symbols?q=AAP` | public | Prefix search, returns up to 20 symbols |
| GET | `/symbols/:symbol` | public | Exact match with live quote data |

### Phase 2 — Candles & News

| Method | Path | Auth | Description |
| ------ | ---- | ---- | ----------- |
| GET | `/candles/:symbol` | public | Historical OHLCV. Params: `resolution` (`daily`\|`weekly`\|`monthly`), `range` (`5d`\|`1m`\|`3m`\|`ytd`\|`1y`\|`5y`\|`max`), `from`, `to` |
| GET | `/news/market` | public | General market news (15-min cache) |
| GET | `/news/:symbol` | public | Company news |

Candle response: `{ symbol, resolution, candles: [{ ts, open, high, low, close, adjusted_close, volume }] }`

### Phase 3 — Picks & Channels

| Method | Path | Auth | Description |
| ------ | ---- | ---- | ----------- |
| GET | `/picks` | public | Resolved picks + performance. Filters: `channel_id`, `symbol`, `sentiment`, `video_id` |
| GET | `/channels` | public | List tracked channels |
| GET | `/channels/videos` | public | Sync history |
| POST | `/channels` | **admin** | Add a tracked channel, kicks off a 7-day backfill |
| DELETE | `/channels/:id` | **admin** | Soft-delete (deactivate) a channel |
| POST | `/channels/sync` | **admin** | Manually trigger a resync |
| POST | `/channels/videos/:id/process` | **admin** | Re-run the pipeline for one video |
| GET | `/channels/videos/:id/transcript` | **admin** | Debug: live transcript fetch |
| GET | `/channels/videos/:id/extract-debug` | **admin** | Debug: live Gemini extraction |

> The mutating and debug routes are admin-gated because each one spends YouTube API or
> Gemini quota. Everything else stays public so the app is fully browsable without an account.

### Phase 4 — Auth

| Method | Path | Auth | Description |
| ------ | ---- | ---- | ----------- |
| POST | `/auth/register` | public | → `201 { token, user }` |
| POST | `/auth/login` | public | → `200 { token, user }` |
| GET | `/auth/me` | required | → `{ user }`, re-read from the DB |

### Phase 5 — Watchlists

Every route requires auth and is scoped to the caller. A list that doesn't exist and one owned by
someone else both answer `404`, so the ids of other users' watchlists can't be probed. `symbols` is
an ordered array of plain tickers — the client enriches prices separately via `/symbols/batch`.

| Method | Path | Auth | Description |
| ------ | ---- | ---- | ----------- |
| GET | `/watchlists` | required | → `[{ id, name, is_public, created_at, symbols: ["AAPL", …] }]` |
| POST | `/watchlists` | required | `{ name }` → `201` the new list. Blank name → `New Watchlist`; duplicate → `400` |
| PATCH | `/watchlists/:id` | required | `{ name }` → the updated list |
| DELETE | `/watchlists/:id` | required | → `204`; symbol rows go with it via cascade |
| POST | `/watchlists/:id/symbols` | required | `{ symbol }` → the updated list. Appends, idempotent. Unknown ticker → `400` |
| PUT | `/watchlists/:id/symbols` | required | `{ symbols: [...] }` → the updated list. Full-array reorder |
| DELETE | `/watchlists/:id/symbols/:symbol` | required | → `204` |

### Phase 6 — Accounts, Trades & Holdings

Every route requires auth. Trades and holdings are scoped to an **account**, and ownership is
enforced through `accounts.user_id` — a trade or account owned by someone else answers `404`, so
ids can't be probed. Trade mutations recompute the affected holding in the same transaction, so
holdings are read-only from the API's perspective. The book is **long-only**: any mutation that
would leave a sell oversold at its point in time (including an edit, or deleting a buy a later
sell depends on) is rejected `400` and rolled back.

| Method | Path | Auth | Description |
| ------ | ---- | ---- | ----------- |
| GET | `/accounts` | required | → `[{ id, name, type, created_at }]`, oldest first |
| POST | `/accounts` | required | `{ name?, type? }` → `201` the new account. Needs a name or a type; duplicate name → `400` |
| PATCH | `/accounts/:id` | required | `{ name?, type? }` → the updated account. `name: ""` clears the nickname; the result must keep a name or a type |
| DELETE | `/accounts/:id` | required | → `204`; its trades + holdings cascade away |
| GET | `/trades?account_id=…&symbol=AAPL` | required | → `[{ id, account_id, symbol, side, quantity, price, currency, traded_at, note, updated_at }]`, oldest first. `account_id` required, `symbol` optional |
| POST | `/trades` | required | `{ account_id, symbol, side, quantity, price, currency, traded_at, note? }` → `201`. Unknown ticker / oversell → `400` |
| PATCH | `/trades/:id` | required | Partial `{ side?, quantity?, price?, currency?, traded_at?, note? }` → the updated trade. Oversell → `400` |
| DELETE | `/trades/:id` | required | → `204`. Deleting a buy that a later sell needs → `400` |
| GET | `/holdings?account_id=…` | required | → `[{ symbol, quantity, avg_cost, realized_pnl, currency, updated_at }]`. `?all=1` includes flat (closed) positions |
| GET | `/portfolio/summary` | required | → `{ total_value, cost_basis, return_abs, return_pct, accounts: [{ id, name, type, value, cost_basis, return_abs, return_pct }], holdings: [...] }`. Positions priced at the current market; `holdings` is merged by ticker across accounts (allocation donut) |
| GET | `/portfolio/history?range=ytd` | required | → `{ range, series: [{ date, value, invested }] }` summed across all the user's accounts. `range` ∈ `1w`\|`1m`\|`3m`\|`6m`\|`ytd`\|`1y`\|`all` |
| GET | `/portfolio/accounts/:id` | required | → `{ account, summary, holdings: [{ symbol, name, currency, quantity, avg_cost, price, market_value, cost_value, realized_pnl, return_abs, return_pct }] }`. Foreign/missing → `404` |
| GET | `/portfolio/accounts/:id/history?range=ytd` | required | → `{ range, series: [{ date, value, invested }] }` for one account |
| GET | `/portfolio/realized?year=2026` | required | → `{ year, years, realized, ytd_realized, lifetime_realized, currencies, by_symbol, by_day, by_month, by_year }` across all accounts. `year` defaults to the current UTC year; invalid → `400` |
| GET | `/portfolio/accounts/:id/realized?year=2026` | required | Same shape, for one account |

> **`invested` is cumulative net contributions** to that day (Σ buy cost − Σ sell proceeds), from trades only. The client rebases the chart to `value + (investedLast − invested)` so a deposit (a buy) is treated as capital present from the start rather than a gain — otherwise a fresh buy would step the line up and read as a huge return. The rebased line still ends at the real current value.

---

## Users — Phase 4 Detail

### Decisions

| Decision | Choice |
| -------- | ------ |
| Token transport | JWT in `localStorage`, sent as `Authorization: Bearer <token>` |
| Registration | email + username + password, bcrypt (cost 12). `username` is stored now so later profile/social features have a stable handle |
| Access scope | Reads stay public; pipeline writes require `users.is_admin` |
| Picks ownership | Stays global — no `user_id` on `tracked_channels` / `videos` / `picks` |
| UI scope | `/login`, `/register`, `/account` (becomes `/profile` in Phase 5), plus the Navbar account menu |

### Server

New deps: `bcryptjs`, `jsonwebtoken`. New env var: **`JWT_SECRET`** — the server throws at
startup if it's missing, so a silently-unsigned token is impossible.

> `bcryptjs` rather than `bcrypt`: the latter is a native module needing node-gyp and Visual
> Studio build tools on Windows. `bcryptjs` is pure JS, API-compatible, and produces identical
> hashes — slower, which is irrelevant at login frequency.

**`src/lib/auth.js`** — `hashPassword`, `verifyPassword`, `signToken` (payload
`{ sub, username, is_admin }`, 7-day expiry), `verifyToken`, and `publicUser(row)` which
strips `password_hash`. Every route returning a user goes through `publicUser`.

**`src/middleware/auth.js`** — three exports, deliberately separated:

| Export | Behavior |
| ------ | -------- |
| `attachUser` | Reads the `Bearer` header, verifies, sets `req.user`. **Never rejects** — mounted globally |
| `requireAuth` | 401 if there's no valid `req.user` |
| `requireAdmin` | `requireAuth` + 403 unless `req.user.is_admin` |

**Validation:** email matches a basic pattern; username 3–30 chars of `[a-zA-Z0-9_]`;
password min 8 chars.

**Login does not leak which field was wrong** — a bad email and a bad password both return
`401 { error: 'Invalid email or password' }`. Registration *does* distinguish "email taken"
from "username taken" (both are discoverable anyway, and the UX matters), relying on the
unique indexes and catching Postgres error `23505` rather than a check-then-insert race.

### Client

- **`lib/api/auth.js`** — `register`, `login`, `fetchMe`, plus an `authFetch(url, options)`
  helper that merges in the `Authorization` header. Only the newly-protected calls in
  `lib/api/picks.js` switch to `authFetch`; public fetches are untouched.
- **`context/AuthContext.jsx`** — modeled on the existing `ThemeContext`. Exposes
  `{ user, token, loading, login, register, logout, isAdmin }`. Token key `tradex_token`.
  On mount with a token present it calls `fetchMe()` to validate; a 401 clears the token and
  logs out, which is what handles expiry. `loading` stays true until that first call settles
  so protected UI doesn't flash the logged-out state.
- **Routes** — `/login`, `/register` (`pages/Auth/`), `/account` (`pages/Account/`, wrapped
  in a small `RequireAuth` that redirects to `/login`).
- **Navbar** — the `User` icon becomes a real dropdown: logged out → "Log in" /
  "Create account"; logged in → username, "Account", "Log out". Reuses the click-outside
  pattern already used by the search dropdown in the same file.
- **Admin gating** — the Run-pipeline / sync / add-channel controls in the Picks pages
  render only when `isAdmin`. This is cosmetic; the server check is the real boundary.

---

## Environment Variables

Server (`server/.env`) — never read or edited by tooling; maintain it by hand:

`DATABASE_URL`, `PORT`, `FINNHUB_API_KEY`, `ALPHA_API_KEY`, `YOUTUBE_API_KEY`,
`GEMINI_API_KEY`, `CANDLE_SERVICE_URL`, `PYTHON_SERVICE_URL`, `JWT_SECRET` *(Phase 4)*

---

## ToS Notes

- **Finnhub:** personal use only — no redistribution, no commercial use. Data must be deleted if the subscription ends.
- **Alpha Vantage:** free tier, 25 requests/day. Same personal-use posture.
- **YouTube / Gemini:** quota-limited; the admin gate in Phase 4 exists partly to stop anonymous callers from spending it.
- Phase 5 sharing (watchlists and accounts shown to other signed-in users, with live prices) is likely fine for a portfolio project but would require commercial agreements if the app ever goes public.

---

## Backlog

Raised and deliberately deferred:

- Username autocomplete when sharing (more social; exposes usernames to search)
- Discover feed of public shares
- AI video summaries into journal entries (spends Gemini quota — needs a per-user cap)
- Free-form topic tags on notes
- Sharing pages with groups
- Stock-split adjustment in the holdings replay
- Final names for journal entries and pages

---

## Notes

- This project is intentionally scoped for a portfolio — avoid over-engineering
- A clear README and architecture diagram will be valuable for recruiter visibility
- A live deployment link on a resume significantly increases impact
