const { replay, OversellError } = require('./avgCost');

// Replays an account's full trade history for one symbol and writes the
// resulting position into portfolio_holdings.
//
// Runs on a caller-supplied transaction `client` (not the pool) so it commits
// atomically with the trade write that triggered it. Recomputing from scratch —
// rather than nudging the stored row — is what keeps the aggregate correct
// through edits and deletes, which can change a trade's quantity, price, or even
// its place in the replay order (traded_at).
//
// Long-only: a sell that exceeds the shares held at that chronological point
// throws OversellError, which rolls the triggering write back. Because the whole
// history is replayed in traded_at order, this also catches an edit or an
// out-of-order trade that would retroactively make some later sell an oversell.
async function recomputeHolding(client, accountId, symbolId) {
  const { rows } = await client.query(
    `SELECT side, quantity, price, currency,
            (traded_at AT TIME ZONE 'UTC')::date::text AS date
       FROM trades
      WHERE account_id = $1 AND symbol_id = $2
      ORDER BY traded_at, created_at`,
    [accountId, symbolId],
  );

  const position = replay(rows);

  await client.query(
    `INSERT INTO portfolio_holdings
       (account_id, symbol_id, quantity, avg_cost, realized_pnl, currency, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (account_id, symbol_id) DO UPDATE
       SET quantity     = EXCLUDED.quantity,
           avg_cost     = EXCLUDED.avg_cost,
           realized_pnl = EXCLUDED.realized_pnl,
           currency     = EXCLUDED.currency,
           updated_at   = NOW()`,
    [
      accountId,
      symbolId,
      position.quantity,
      position.avg_cost,
      position.realized,
      position.currency,
    ],
  );
}

module.exports = { recomputeHolding, OversellError };
