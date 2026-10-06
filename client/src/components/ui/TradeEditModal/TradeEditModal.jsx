import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { updateTrade } from '../../../lib/api/trades';
import { useSnackbar } from '../../../context/SnackbarContext';
import './TradeEditModal.css';

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP'];

const numFmt = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function dollar(val) {
  const n = Number(val);
  return Number.isFinite(n) ? `$${numFmt.format(n)}` : '—';
}

function qtyLabel(val) {
  const n = parseFloat(val);
  if (!Number.isFinite(n)) return '';
  // Trim trailing zeros from the DECIMAL(18,6) the API returns.
  return String(Number(n.toFixed(6)));
}

// Edits an existing trade in a dialog, apart from the add form in TradesPanel.
// Owns the update call; onSaved refreshes the page's trades and holdings.
function TradeEditModal({ symbol, trade, onCancel, onSaved }) {
  const { showSnackbar } = useSnackbar();
  const [form, setForm] = useState(() => ({
    side: trade.side,
    quantity: qtyLabel(trade.quantity),
    price: String(parseFloat(trade.price)),
    currency: trade.currency,
    traded_at: trade.traded_at.split('T')[0],
    note: trade.note || '',
  }));
  const [submitting, setSubmitting] = useState(false);
  const firstFieldRef = useRef(null);

  useEffect(() => {
    firstFieldRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onCancel();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const setField = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const currencyOptions = [...new Set([form.currency, ...CURRENCIES])];

  const qty = Number(form.quantity);
  const price = Number(form.price);
  const estimatedCost =
    form.quantity !== '' && form.price !== '' && Number.isFinite(qty) && Number.isFinite(price)
      ? qty * price
      : null;

  async function submit(e) {
    e.preventDefault();
    if (!Number.isFinite(qty) || qty <= 0) {
      showSnackbar({ message: 'Enter a quantity greater than 0', variant: 'error' });
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      showSnackbar({ message: 'Enter a valid price', variant: 'error' });
      return;
    }
    if (!form.traded_at) {
      showSnackbar({ message: 'Pick a trade date', variant: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      await updateTrade(trade.id, {
        side: form.side,
        quantity: qty,
        price,
        currency: form.currency,
        traded_at: form.traded_at,
        note: form.note.trim() || null,
      });
      showSnackbar({ message: 'Trade updated', variant: 'success' });
      onSaved();
    } catch (err) {
      showSnackbar({ message: err.message || 'Could not save trade', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div className="trade-edit__overlay" onMouseDown={onCancel}>
      <form
        className="trade-edit"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        aria-label={`Edit ${symbol} trade`}
      >
        <h2 className="trade-edit__title">Edit trade · {symbol}</h2>

        <div className="trade-edit__side-toggle" role="group" aria-label="Trade side">
          <button
            type="button"
            className={`trade-edit__side trade-edit__side--buy ${form.side === 'buy' ? 'is-active' : ''}`}
            onClick={() => setForm((f) => ({ ...f, side: 'buy' }))}
          >
            Buy
          </button>
          <button
            type="button"
            className={`trade-edit__side trade-edit__side--sell ${form.side === 'sell' ? 'is-active' : ''}`}
            onClick={() => setForm((f) => ({ ...f, side: 'sell' }))}
          >
            Sell
          </button>
        </div>

        <div className="trade-edit__fields">
          <label className="trade-edit__field">
            <span>Quantity</span>
            <input
              ref={firstFieldRef}
              type="number"
              min="0"
              step="any"
              value={form.quantity}
              onChange={setField('quantity')}
              placeholder="0"
            />
          </label>
          <label className="trade-edit__field">
            <span>Price</span>
            <input type="number" min="0" step="any" value={form.price} onChange={setField('price')} placeholder="0.00" />
          </label>
          <label className="trade-edit__field">
            <span>Currency</span>
            <select value={form.currency} onChange={setField('currency')}>
              {currencyOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="trade-edit__field">
            <span>Date</span>
            <input type="date" value={form.traded_at} onChange={setField('traded_at')} />
          </label>
        </div>

        <label className="trade-edit__field">
          <span>Note (optional)</span>
          <input type="text" maxLength={280} value={form.note} onChange={setField('note')} placeholder="e.g. earnings dip" />
        </label>

        <div className="trade-edit__estimate">
          <span>Estimated cost</span>
          <span className="trade-edit__estimate-value">
            {estimatedCost != null ? `${dollar(estimatedCost)} ${form.currency}` : '—'}
          </span>
        </div>

        <div className="trade-edit__actions">
          <button type="button" className="trade-edit__btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="trade-edit__btn trade-edit__btn--primary" disabled={submitting}>
            {submitting ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

export default TradeEditModal;
