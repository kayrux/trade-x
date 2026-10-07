import { useNavigate } from 'react-router-dom';
import { formatMoney, formatSignedMoney, formatQty, changeClass } from './portfolioFormat';
import './RealizedGainsTable.css';

// Shared by the Portfolio and Account Details pages. Page-local rather than in
// components/ui/ because it reads this folder's formatters directly — the same
// reason portfolioFormat.js lives here.
//
// Shows every ticker sold in the year, including partial sells and break-even
// sales. A ticker can appear here while being absent from the allocation donut:
// realized gains come from trades, so a fully closed position still has them,
// whereas the donut only sees open positions.
function RealizedGainsTable({ rows, loading, year, secret = (node) => node }) {
  const navigate = useNavigate();

  if (loading) {
    return <p className="realized-gains__empty">Loading realized gains…</p>;
  }
  if (!rows.length) {
    return <p className="realized-gains__empty">No sales in {year}.</p>;
  }

  return (
    <div className="realized-gains__table-wrap">
      <table className="realized-gains__table">
        <thead>
          <tr>
            <th>Holdings</th>
            <th>Currency</th>
            <th className="num">Realized</th>
            <th className="num">Quantity sold</th>
            <th className="num">Proceeds</th>
            <th className="num">Cost</th>
            <th className="num">Sells</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.symbol}
              className="realized-gains__row"
              onClick={() => navigate(`/symbol/${encodeURIComponent(r.symbol)}`)}
            >
              <td>
                <div className="realized-gains__sym">
                  <span className="realized-gains__ticker">{r.symbol}</span>
                  {r.name && <span className="realized-gains__name">{r.name}</span>}
                </div>
              </td>
              <td>{r.currency || 'Mixed'}</td>
              <td className="num">
                <span className={`realized-gains__abs realized-gains__abs--${changeClass(r.realized)}`}>
                  {secret(formatSignedMoney(r.realized))}
                </span>
              </td>
              <td className="num">{formatQty(r.quantity_sold)}</td>
              <td className="num">{secret(formatMoney(r.proceeds))}</td>
              <td className="num">{secret(formatMoney(r.cost))}</td>
              <td className="num">{r.sells}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default RealizedGainsTable;
