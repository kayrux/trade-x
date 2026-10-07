const pool = require('../db');
const { replay } = require('./avgCost');

// Dated realized gains/losses.
//
// portfolio_holdings.realized_pnl is a lifetime scalar with no date, so it can't
// answer "realized in 2026". This module re-derives realized P&L from trades and
// emits one event per sell, each carrying the UTC day it happened on. Every view
// — the YTD figure, the by-ticker table, a future calendar — is a grouping of
// that event list.
//
// Currency: for one symbol the sell proceeds and the average cost are both in
// the trade's own currency, so each by_symbol row is correct in its own
// currency. Only the cross-symbol totals are a nominal mix, matching the
// no-FX simplification in portfolioValue.js.

// All of an account's sells, as dated realized events.
//
// Deliberately selects the account's ENTIRE trade history: the replay needs each
// symbol's complete history to know the average cost at the moment of every
// sell. Filtering trades by year here would make every sell look like a sale of
// zero-cost shares. Filter the events, not the trades.
async function accountRealizedEvents(accountId) {
  const { rows } = await pool.query(
    `SELECT t.symbol_id, s.symbol, s.name, t.side, t.quantity, t.price, t.currency,
            (t.traded_at AT TIME ZONE 'UTC')::date::text AS date
       FROM trades t
       JOIN symbols s ON s.id = t.symbol_id
      WHERE t.account_id = $1
      ORDER BY t.symbol_id, t.traded_at, t.created_at`,
    [accountId],
  );

  const events = [];
  let i = 0;
  while (i < rows.length) {
    // Group by symbol_id, not ticker: ~28 tickers sit on two symbols rows under
    // different FIGIs, and merging two cost bases into one replay can both
    // distort the average and manufacture a phantom oversell. Tickers are merged
    // later, at presentation.
    const symbolId = rows[i].symbol_id;
    const group = [];
    while (i < rows.length && rows[i].symbol_id === symbolId) group.push(rows[i++]);

    const { events: sells, clamped } = replay(group, { onOversell: 'clamp' });
    if (clamped) {
      console.warn(
        `realized: clamped an oversell for ${group[0].symbol} in account ${accountId}`,
      );
    }
    for (const e of sells) {
      events.push({
        date: e.date,
        symbol: group[0].symbol,
        name: group[0].name,
        currency: e.currency,
        quantity: e.quantity,
        price: e.price,
        realized: e.realized,
      });
    }
  }
  return events;
}

async function realizedEventsForAccounts(accountIds) {
  if (!accountIds.length) return [];
  const perAccount = await Promise.all(accountIds.map(accountRealizedEvents));
  return perAccount.flat();
}

function currentYearUTC() {
  return new Date().getUTCFullYear();
}

// Events are already keyed by UTC date, so comparing the year as a string keeps
// any local timezone from re-entering.
function eventYear(event) {
  return Number(event.date.slice(0, 4));
}

// Accumulates { realized, sells } into `map` under `key`, seeded from `seed`.
function bucket(map, key, seed, event) {
  let row = map.get(key);
  if (!row) {
    row = { ...seed, realized: 0, sells: 0 };
    map.set(key, row);
  }
  row.realized += event.realized;
  row.sells += 1;
  return row;
}

// Rolls an event list up for one year, plus the figures that don't depend on the
// selected year (ytd_realized, lifetime_realized, years, by_year). Pure — the
// calendar views are groupings of the same event list, nothing more.
//
// by_day and by_month cover the selected year; by_year covers every year, which
// is what lets the All-time view render without a refetch when the year changes.
// A bucket exists only when the period had at least one sell, so an absent day
// means "no sales" while a present one reading $0.00 means "sales that netted
// zero" — two different things on the calendar.
function summariseRealized(events, year) {
  const ytdYear = currentYearUTC();
  const years = new Set();
  const currencies = new Set();
  const bySymbol = new Map();
  const byDay = new Map();
  const byMonth = new Map();
  const byYear = new Map();

  let realized = 0;
  let ytdRealized = 0;
  let lifetimeRealized = 0;

  for (const e of events) {
    const y = eventYear(e);
    years.add(y);
    lifetimeRealized += e.realized;
    if (y === ytdYear) ytdRealized += e.realized;
    bucket(byYear, y, { year: y }, e);
    if (y !== year) continue;

    realized += e.realized;
    if (e.currency) currencies.add(e.currency);

    const month = Number(e.date.slice(5, 7));
    bucket(byDay, e.date, { date: e.date }, e);
    bucket(byMonth, month, { month }, e);

    // Merged by ticker, matching the allocation donut.
    let row = bySymbol.get(e.symbol);
    if (!row) {
      row = {
        symbol: e.symbol,
        name: e.name,
        currency: e.currency,
        realized: 0,
        quantity_sold: 0,
        proceeds: 0,
        cost: 0,
        sells: 0,
      };
      bySymbol.set(e.symbol, row);
    }
    row.realized += e.realized;
    row.quantity_sold += e.quantity;
    row.proceeds += e.price * e.quantity;
    row.cost += e.price * e.quantity - e.realized;
    row.sells += 1;
    if (row.currency && e.currency && row.currency !== e.currency) row.currency = null;
  }

  return {
    year,
    years: [...years].sort((a, b) => b - a),
    realized,
    ytd_realized: ytdRealized,
    lifetime_realized: lifetimeRealized,
    currencies: [...currencies].sort(),
    // Every ticker sold in the year, including break-even sells — a sale at zero
    // gain is still information.
    by_symbol: [...bySymbol.values()].sort((a, b) => b.realized - a.realized),
    // Sorted here rather than relied on from insertion order: events arrive as
    // per-account blocks concatenated, so they are not globally ordered. A
    // 'YYYY-MM-DD' key sorts lexically exactly as it sorts chronologically.
    by_day: [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
    by_month: [...byMonth.values()].sort((a, b) => a.month - b.month),
    by_year: [...byYear.values()].sort((a, b) => b.year - a.year),
  };
}

module.exports = {
  accountRealizedEvents,
  realizedEventsForAccounts,
  summariseRealized,
  currentYearUTC,
};
