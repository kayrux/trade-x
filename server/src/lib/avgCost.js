// Average-cost replay of a single symbol's trade history. The one implementation
// of cost basis in this codebase: the write path (holdings.js) uses the final
// position, the read path (realized.js) uses the dated sell events. Pure — no
// database, so both callers share the arithmetic rather than reimplementing it.

// Float dust tolerance so a legitimate full close (e.g. buy 10, sell 10) isn't
// misread as an oversell by a rounding hair.
const EPSILON = 1e-9;

// Thrown when the replay would drive the running quantity below zero — i.e. a
// sell that exceeds the shares held at that point in time. The trades route
// turns this into a 400 and the surrounding transaction rolls the write back.
class OversellError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OversellError';
    this.code = 'OVERSELL';
  }
}

// Replays `trades` — one symbol, ascending by (traded_at, created_at), each row
// { side, quantity, price, currency, date } with `date` already a UTC
// 'YYYY-MM-DD' string. Returns the final position plus one event per sell.
//
// `onOversell` is 'throw' for the write path, where rejecting the trade is the
// point, or 'clamp' for reads, where the write-path guard means malformed
// history can't exist and a 500 on an unreachable state would be worse than a
// near-correct number. Clamping sells only what was held and sets `clamped`.
//
// pg hands DECIMAL back as a string, so the Number() coercion lives here and
// both callers inherit it.
function replay(trades, { onOversell = 'throw' } = {}) {
  let qty = 0;
  let avgCost = 0; // cost of the open shares; only meaningful while qty > 0
  let realized = 0;
  let clamped = false;
  // All trades for a symbol in one account share a currency; carry the latest
  // seen so the holding can show amounts without re-joining.
  let currency = null;
  const events = [];

  for (const t of trades) {
    const q = Number(t.quantity);
    const price = Number(t.price);
    currency = t.currency;

    if (t.side === 'buy') {
      const nextQty = qty + q;
      avgCost = nextQty === 0 ? 0 : (avgCost * qty + price * q) / nextQty;
      qty = nextQty;
      continue;
    }

    let sellable = q;
    if (q > qty + EPSILON) {
      if (onOversell === 'throw') {
        throw new OversellError(
          `Selling ${q} shares on ${t.date} exceeds the ${Number(qty.toFixed(6))} held at that point`,
        );
      }
      sellable = qty;
      clamped = true;
    }

    if (sellable > 0) {
      const gain = (price - avgCost) * sellable;
      realized += gain;
      events.push({
        date: t.date,
        quantity: sellable,
        price,
        avg_cost: avgCost,
        realized: gain,
        currency: t.currency,
      });
    }

    qty -= sellable;
    if (qty <= EPSILON) {
      qty = 0; // kill float dust at a full close
      avgCost = 0;
    }
  }

  return {
    quantity: qty,
    avg_cost: qty > 0 ? avgCost : null,
    realized,
    currency,
    events,
    clamped,
  };
}

module.exports = { replay, OversellError };
