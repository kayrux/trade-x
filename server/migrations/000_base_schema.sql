-- Migration 000: Base market-data schema (Phase 1–2).
-- These tables predate the numbered migrations and were originally created by hand
-- from PLAN.md, so no later file creates them. This file reproduces their pre-001
-- shape so `npm run db:setup` can build the whole schema on an empty database.
-- Safe to re-run: IF NOT EXISTS throughout.
--
-- Not created here on purpose:
--   symbol_candles.source, candle_coverage, the weekly/monthly views → 001
--   AV:* commodity rows                                              → 002_commodities

CREATE TABLE IF NOT EXISTS symbols (
    id         VARCHAR PRIMARY KEY,           -- FIGI, not the ticker (see CLAUDE.md)
    symbol     VARCHAR NOT NULL,
    name       VARCHAR,
    exchange   VARCHAR,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_symbols_symbol ON symbols (symbol);

CREATE TABLE IF NOT EXISTS symbol_quotes (
    symbol_id  VARCHAR PRIMARY KEY REFERENCES symbols(id),
    last_price NUMERIC,
    open       NUMERIC,
    high       NUMERIC,
    low        NUMERIC,
    volume     BIGINT,
    synced_at  TIMESTAMP,
    prev_close NUMERIC
);

CREATE TABLE IF NOT EXISTS symbol_profiles (
    symbol_id          VARCHAR PRIMARY KEY REFERENCES symbols(id),
    market_cap         NUMERIC,
    industry           VARCHAR,
    shares_outstanding NUMERIC,
    ipo_date           DATE,
    weburl             VARCHAR,
    week52_high        NUMERIC,
    week52_low         NUMERIC,
    beta               NUMERIC,
    synced_at          TIMESTAMP
);

CREATE TABLE IF NOT EXISTS symbol_candles (
    id             BIGSERIAL PRIMARY KEY,
    symbol_id      VARCHAR       NOT NULL REFERENCES symbols(id) ON DELETE CASCADE,
    resolution     VARCHAR(10)   NOT NULL,
    ts             TIMESTAMPTZ   NOT NULL,
    open           NUMERIC(18,6) NOT NULL,
    high           NUMERIC(18,6) NOT NULL,
    low            NUMERIC(18,6) NOT NULL,
    close          NUMERIC(18,6) NOT NULL,
    adjusted_close NUMERIC(18,6),
    volume         BIGINT        NOT NULL DEFAULT 0,
    synced_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CONSTRAINT symbol_candles_unique UNIQUE (symbol_id, resolution, ts)
);

CREATE INDEX IF NOT EXISTS idx_symbol_candles_lookup
    ON symbol_candles (symbol_id, resolution, ts DESC);

CREATE TABLE IF NOT EXISTS symbol_candle_meta (
    symbol_id  VARCHAR     NOT NULL REFERENCES symbols(id) ON DELETE CASCADE,
    resolution VARCHAR(10) NOT NULL,
    first_ts   TIMESTAMPTZ,
    last_ts    TIMESTAMPTZ,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (symbol_id, resolution)
);
