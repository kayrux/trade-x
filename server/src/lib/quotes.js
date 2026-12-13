const axios = require('axios');
const pool = require('../db');

const QUOTE_STALE_MS = 30 * 1000; // 30 seconds

// Commodities (Alpha Vantage) have no Finnhub quote — they use AV: pseudo-ids
// and the COMMODITY exchange, and must never be sent to Finnhub /quote.
function isCommodity(id, exchange) {
  return exchange === 'COMMODITY' || String(id).startsWith('AV:');
}

// Fetches a live Finnhub quote and upserts it into symbol_quotes.
async function refreshQuote(symbolId, ticker) {
  const { data } = await axios.get('https://finnhub.io/api/v1/quote', {
    params: { symbol: ticker, token: process.env.FINNHUB_API_KEY },
  });

  const synced_at = new Date();
  await pool.query(
    `INSERT INTO symbol_quotes (symbol_id, last_price, open, high, low, volume, prev_close, synced_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (symbol_id) DO UPDATE SET
       last_price = EXCLUDED.last_price,
       open       = EXCLUDED.open,
       high       = EXCLUDED.high,
       low        = EXCLUDED.low,
       volume     = EXCLUDED.volume,
       prev_close = EXCLUDED.prev_close,
       synced_at  = EXCLUDED.synced_at`,
    [symbolId, data.c, data.o, data.h, data.l, data.v, data.pc],
  );

  return {
    last_price: data.c,
    open: data.o,
    high: data.h,
    low: data.l,
    volume: data.v,
    prev_close: data.pc,
    synced_at,
  };
}

// Portfolio views hit several priced endpoints at once; dedupe concurrent refreshes.
const inFlight = new Map();

function refreshQuoteOnce(symbolId, ticker) {
  if (!inFlight.has(symbolId)) {
    inFlight.set(
      symbolId,
      refreshQuote(symbolId, ticker).finally(() => inFlight.delete(symbolId)),
    );
  }
  return inFlight.get(symbolId);
}

// Finnhub allows 60 calls/min; a portfolio load must leave room for everything else.
const MAX_REFRESH_PER_CALL = 30;

// rows: { id, symbol, exchange, synced_at }. A failed refresh keeps the stored price.
async function refreshStaleQuotes(rows, maxAgeMs = QUOTE_STALE_MS) {
  const cutoff = Date.now() - maxAgeMs;
  const stale = rows
    .filter((r) => !isCommodity(r.id, r.exchange))
    .filter((r) => !r.synced_at || new Date(r.synced_at).getTime() < cutoff)
    .sort((a, b) => new Date(a.synced_at || 0) - new Date(b.synced_at || 0))
    .slice(0, MAX_REFRESH_PER_CALL);

  await Promise.all(
    stale.map((r) =>
      refreshQuoteOnce(r.id, r.symbol).catch((err) =>
        console.error(`refreshQuote ${r.symbol} failed:`, err.message),
      ),
    ),
  );
}

module.exports = { QUOTE_STALE_MS, isCommodity, refreshQuote, refreshStaleQuotes };
