import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { formatMoney, formatQty } from '../Portfolio/portfolioFormat';
import './ActivityModal.css';

// Local midnight, so the day can't shift back in a western timezone.
function fullDate(tradedAt) {
  const date = new Date(`${String(tradedAt).split('T')[0]}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function ActivityModal({ trades, accountName, onClose, secret = (node) => node }) {
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const hasNotes = trades.some((t) => t.note);

  return createPortal(
    <div className="activity-modal__overlay" onMouseDown={onClose}>
      <div
        className="activity-modal"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Activity — ${accountName}`}
      >
        <header className="activity-modal__header">
          <h2 className="activity-modal__title">Activity</h2>
          <span className="activity-modal__count">
            {trades.length} trade{trades.length === 1 ? '' : 's'} · {accountName}
          </span>
          <button
            type="button"
            className="activity-modal__close"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        <div className="activity-modal__body">
          <div className="activity-modal__table-wrap">
            <table className="activity-modal__table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Side</th>
                  <th>Symbol</th>
                  <th className="num">Quantity</th>
                  <th className="num">Price</th>
                  <th className="num">Total</th>
                  {hasNotes && <th>Note</th>}
                </tr>
              </thead>
              <tbody>
                {trades.map((t) => (
                  <tr key={t.id}>
                    <td className="activity-modal__date">{fullDate(t.traded_at)}</td>
                    <td>
                      <span className={`activity-modal__side activity-modal__side--${t.side}`}>
                        {t.side === 'buy' ? 'Buy' : 'Sell'}
                      </span>
                    </td>
                    <td className="activity-modal__ticker">{t.symbol}</td>
                    <td className="num">{formatQty(t.quantity)}</td>
                    <td className="num">{secret(formatMoney(t.price))}</td>
                    <td className="num activity-modal__total">
                      {/* DECIMAL columns arrive as strings. */}
                      {secret(formatMoney(Number(t.quantity) * Number(t.price)))}
                    </td>
                    {hasNotes && <td className="activity-modal__note">{t.note || '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default ActivityModal;
