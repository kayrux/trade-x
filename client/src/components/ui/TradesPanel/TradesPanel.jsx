import { useState, useMemo, useEffect, useRef } from 'react';
import { createTrade } from '../../../lib/api/trades';
import { useSnackbar } from '../../../context/SnackbarContext';
import { useAccounts, accountLabel } from '../../../context/AccountContext';
import { getMicCurrency } from '../../../lib/constants';
import ConfirmDialog from '../ConfirmDialog/ConfirmDialog';
import './TradesPanel.css';

// Free-label account types offered in the picker; the server stores whatever
// string it's given, so this list is just a convenience.
const ACCOUNT_TYPES = ['TFSA', 'RRSP', 'FHSA', 'RESP', 'LIRA', 'Margin', 'Cash', 'Other'];
const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP'];

// Today's calendar day as YYYY-MM-DD for the date input's default. The trade's
// day is what anchors its chart marker, so the local calendar date is the right
// default — not a UTC one that could roll to tomorrow in the evening.
function todayStr() {
  return new Intl.DateTimeFormat('en-CA').format(new Date());
}

const numFmt = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function dollar(val) {
  const n = Number(val);
  return Number.isFinite(n) ? `$${numFmt.format(n)}` : '—';
}

const emptyForm = (currency, price) => ({
  side: 'buy',
  quantity: '',
  price,
  currency,
  traded_at: todayStr(),
  note: '',
});

function TradesPanel({ symbol, quote, refetch, onTradeChange }) {
  const { showSnackbar } = useSnackbar();
  const {
    accounts,
    activeAccount,
    setActiveAccount,
    createAccount,
  } = useAccounts();

  // Default the trade currency from the symbol's exchange, else USD.
  const defaultCurrency = getMicCurrency(quote?.exchange) || 'USD';
  const lastPrice = parseFloat(quote?.last_price);
  const defaultPrice = Number.isFinite(lastPrice) ? String(lastPrice) : '';

  const [form, setForm] = useState(() => emptyForm(defaultCurrency, defaultPrice));
  // Until the user types a price, the field tracks the live quote.
  const priceEdited = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingTrade, setPendingTrade] = useState(null);

  // First-account creation (empty state only). Managing accounts — creating
  // more, renaming, deleting — lives on the Portfolio / Account Details pages.
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('TFSA');

  // Keep the form's currency default in step with the symbol.
  useEffect(() => {
    setForm((f) => ({ ...f, currency: defaultCurrency }));
  }, [defaultCurrency]);

  useEffect(() => {
    priceEdited.current = false;
  }, [symbol]);

  useEffect(() => {
    if (!priceEdited.current) setForm((f) => ({ ...f, price: defaultPrice }));
  }, [defaultPrice]);

  const resetForm = () => {
    priceEdited.current = false;
    setForm(emptyForm(defaultCurrency, defaultPrice));
  };

  const currencyOptions = useMemo(() => {
    const set = new Set([defaultCurrency, ...CURRENCIES]);
    return [...set];
  }, [defaultCurrency]);

  const setField = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  // Quantity × price — a live preview of what the trade books, before it's saved.
  const qty = Number(form.quantity);
  const price = Number(form.price);
  const total =
    form.quantity !== '' && form.price !== '' && Number.isFinite(qty) && Number.isFinite(price)
      ? qty * price
      : null;

  async function handleCreateAccount(e) {
    e.preventDefault();
    // Nickname is optional; the account falls back to its type for display.
    const created = await createAccount({ name: newName.trim(), type: newType });
    if (created) {
      setNewName('');
      setNewType('TFSA');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const quantity = Number(form.quantity);
    const price = Number(form.price);
    if (!Number.isFinite(quantity) || quantity <= 0) {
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

    setPendingTrade({
      side: form.side,
      quantity,
      price,
      currency: form.currency,
      traded_at: form.traded_at,
      note: form.note.trim() || null,
    });
  }

  async function confirmTrade() {
    setSubmitting(true);
    try {
      await createTrade({ account_id: activeAccount.id, symbol, ...pendingTrade });
      showSnackbar({ message: 'Trade recorded', variant: 'success' });
      setPendingTrade(null);
      resetForm();
      await refetch();
      onTradeChange?.();
    } catch (err) {
      showSnackbar({ message: err.message || 'Could not save trade', variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  // First-account form for the empty state, so a brand-new user can create one
  // account inline and start recording trades without leaving the symbol page.
  const newAccountForm = (
    <form className="trades-panel__account-form" onSubmit={handleCreateAccount}>
      <input
        type="text"
        value={newName}
        onChange={(e) => setNewName(e.target.value)}
        placeholder="Nickname (optional)"
        maxLength={60}
        autoFocus
      />
      <select value={newType} onChange={(e) => setNewType(e.target.value)}>
        {ACCOUNT_TYPES.map((t) => (
          <option key={t} value={t}>{t}</option>
        ))}
      </select>
      <div className="trades-panel__actions">
        <button type="submit" className="trades-panel__submit">Create account</button>
      </div>
    </form>
  );

  return (
    <section className="trades-panel">
      <p className="trades-panel__heading">My Trades</p>

      {/* Account selector */}
      <div className="trades-panel__account-bar">
        {accounts.length > 0 && (
          <select
            className="trades-panel__account-select"
            value={activeAccount?.id || ''}
            onChange={(e) => setActiveAccount(e.target.value)}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {accountLabel(a)}{a.name && a.type ? ` · ${a.type}` : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      {accounts.length === 0 ? (
        <div className="trades-panel__empty-state">
          <p>Create an investment account (TFSA, RRSP, …) to start tracking trades.</p>
          {newAccountForm}
        </div>
      ) : (
        <form className="trades-panel__form" onSubmit={handleSubmit}>
          <div className="trades-panel__side-toggle" role="group" aria-label="Trade side">
            <button
              type="button"
              className={`trades-panel__side trades-panel__side--buy ${form.side === 'buy' ? 'is-active' : ''}`}
              onClick={() => setForm((f) => ({ ...f, side: 'buy' }))}
            >
              Buy
            </button>
            <button
              type="button"
              className={`trades-panel__side trades-panel__side--sell ${form.side === 'sell' ? 'is-active' : ''}`}
              onClick={() => setForm((f) => ({ ...f, side: 'sell' }))}
            >
              Sell
            </button>
          </div>

          <div className="trades-panel__fields">
            <label className="trades-panel__field">
              <span>Quantity</span>
              <input type="number" min="0" step="any" value={form.quantity} onChange={setField('quantity')} placeholder="0" />
            </label>
            <label className="trades-panel__field">
              <span>Price</span>
              <input
                type="number"
                min="0"
                step="any"
                value={form.price}
                onChange={(e) => {
                  priceEdited.current = true;
                  setField('price')(e);
                }}
                placeholder="0.00"
              />
            </label>
            <label className="trades-panel__field">
              <span>Currency</span>
              <select value={form.currency} onChange={setField('currency')}>
                {currencyOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="trades-panel__field trades-panel__field--date">
              <span>Date</span>
              <input type="date" value={form.traded_at} onChange={setField('traded_at')} />
            </label>
          </div>

          <label className="trades-panel__field">
            <span>Note (optional)</span>
            <input type="text" maxLength={280} value={form.note} onChange={setField('note')} placeholder="e.g. earnings dip" />
          </label>

          <div className="trades-panel__estimate">
            <span>Total</span>
            <span className="trades-panel__estimate-value">
              {total != null ? `${dollar(total)} ${form.currency}` : '—'}
            </span>
          </div>

          <div className="trades-panel__actions">
            <button type="button" className="trades-panel__reset" onClick={resetForm} disabled={submitting}>
              Reset
            </button>
            <button type="submit" className="trades-panel__submit" disabled={submitting}>
              {`Record ${form.side}`}
            </button>
          </div>
        </form>
      )}

      {pendingTrade && (
        <ConfirmDialog
          title="Review trade"
          confirmLabel="Confirm"
          busyLabel="Recording…"
          busy={submitting}
          onConfirm={confirmTrade}
          onCancel={() => setPendingTrade(null)}
        >
          <dl className="confirm-dialog__summary">
            <dt>Action</dt>
            <dd className={`confirm-dialog__side confirm-dialog__side--${pendingTrade.side}`}>
              {pendingTrade.side === 'buy' ? 'Buy' : 'Sell'}
            </dd>
            <dt>Symbol</dt>
            <dd>{symbol}</dd>
            <dt>Account</dt>
            <dd>{accountLabel(activeAccount)}</dd>
            <dt>Date</dt>
            <dd>{pendingTrade.traded_at}</dd>
            <dt>Quantity</dt>
            <dd>{pendingTrade.quantity}</dd>
            <dt>Price</dt>
            <dd>{dollar(pendingTrade.price)} {pendingTrade.currency}</dd>
            {pendingTrade.note && (
              <>
                <dt>Note</dt>
                <dd>{pendingTrade.note}</dd>
              </>
            )}
          </dl>
          <div className="confirm-dialog__total">
            <span>Total</span>
            <span className="confirm-dialog__total-value">
              {dollar(pendingTrade.quantity * pendingTrade.price)} {pendingTrade.currency}
            </span>
          </div>
        </ConfirmDialog>
      )}
    </section>
  );
}

export default TradesPanel;
