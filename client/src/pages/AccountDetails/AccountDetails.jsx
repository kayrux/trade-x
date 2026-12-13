import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Settings, Eye, EyeOff, Maximize2 } from 'lucide-react';
import PageLayout from '../../components/layouts/PageLayout/PageLayout';
import DonutChart from '../../components/ui/DonutChart/DonutChart';
import AccountModal from '../../components/ui/AccountModal/AccountModal';
import ActivityModal from './ActivityModal';
import { fetchAccountDetails, fetchAccountRealized } from '../../lib/api/portfolio';
import { fetchTrades } from '../../lib/api/trades';
import { useSnackbar } from '../../context/SnackbarContext';
import { accountLabel } from '../../context/AccountContext';
import {
  formatMoney,
  formatSignedMoney,
  formatQty,
  changeClass,
  allocationSlices,
  allocationTotal,
  unpricedCount,
  currencyList,
} from '../Portfolio/portfolioFormat';
import './AccountDetails.css';

// Local midnight, so the day can't shift back in a western timezone.
function activityDate(tradedAt) {
  const day = String(tradedAt).split('T')[0];
  const date = new Date(`${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '—';
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

function HoldingsTable({ holdings, totalValue, navigate, secret }) {
  if (!holdings.length) {
    return <p className="account-details__empty">No open positions in this account.</p>;
  }
  return (
    <div className="account-details__table-wrap">
      <table className="account-details__table">
        <thead>
          <tr>
            <th>Holdings</th>
            <th>Currency</th>
            <th className="num">Allocation</th>
            <th className="num">Quantity</th>
            <th className="num">Avg cost</th>
            <th className="num">Price</th>
            <th className="num">Total value</th>
            <th className="num">All-time return</th>
          </tr>
        </thead>
        <tbody>
          {holdings.map((h) => {
            const allocation =
              totalValue && h.market_value != null ? (h.market_value / totalValue) * 100 : null;
            return (
              <tr
                key={h.symbol}
                className="account-details__row"
                onClick={() => navigate(`/symbol/${encodeURIComponent(h.symbol)}`)}
              >
                <td>
                  <div className="account-details__sym">
                    <span className="account-details__ticker">{h.symbol}</span>
                    {h.name && <span className="account-details__name">{h.name}</span>}
                  </div>
                </td>
                <td>{h.currency || '—'}</td>
                <td className="num">{allocation != null ? `${allocation.toFixed(2)}%` : '—'}</td>
                <td className="num">{formatQty(h.quantity)}</td>
                <td className="num">{h.avg_cost != null ? secret(formatMoney(h.avg_cost)) : '—'}</td>
                <td className="num">{h.price != null ? secret(formatMoney(h.price)) : '—'}</td>
                <td className="num account-details__strong">
                  {h.market_value != null ? secret(formatMoney(h.market_value)) : '—'}
                </td>
                <td className="num">
                  {h.return_abs != null ? (
                    <div className="account-details__return">
                      <span className={`account-details__return-abs account-details__return-abs--${changeClass(h.return_abs)}`}>
                        {secret(formatSignedMoney(h.return_abs))}
                      </span>
                      {h.return_pct != null && (
                        <span className={`account-details__badge account-details__badge--${changeClass(h.return_abs)}`}>
                          {Math.abs(h.return_pct).toFixed(2)}%
                        </span>
                      )}
                    </div>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AccountDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSnackbar } = useSnackbar();

  const [details, setDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [hidden, setHidden] = useState(false);

  const [realized, setRealized] = useState(null);
  const [trades, setTrades] = useState([]);
  const [tradesLoading, setTradesLoading] = useState(true);

  const reportError = useCallback(
    (err) => showSnackbar({ message: err?.message || 'Something went wrong', variant: 'error' }),
    [showSnackbar],
  );

  const loadDetails = useCallback(() => {
    setDetailsLoading(true);
    setNotFound(false);
    return fetchAccountDetails(id)
      .then((data) => setDetails(data))
      .catch((err) => {
        if (err?.status === 404) setNotFound(true);
        else reportError(err);
      })
      .finally(() => setDetailsLoading(false));
  }, [id, reportError]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  useEffect(() => {
    let cancelled = false;
    fetchAccountRealized(id)
      .then((data) => !cancelled && setRealized(data))
      .catch((err) => {
        if (cancelled) return;
        setRealized(null);
        if (err?.status !== 404) reportError(err);
      });
    return () => { cancelled = true; };
  }, [id, reportError]);

  useEffect(() => {
    let cancelled = false;
    setTradesLoading(true);
    fetchTrades(id)
      .then((data) => !cancelled && setTrades(data))
      .catch((err) => {
        if (cancelled) return;
        setTrades([]);
        if (err?.status !== 404) reportError(err);
      })
      .finally(() => !cancelled && setTradesLoading(false));
    return () => { cancelled = true; };
  }, [id, reportError]);

  const account = details?.account;
  const summary = details?.summary;
  // Memoised on the raw field: a `?? []` fallback would be a fresh array every
  // render and defeat the memo.
  const rawHoldings = details?.holdings;
  const slices = useMemo(() => allocationSlices(rawHoldings), [rawHoldings]);
  const allocated = useMemo(() => allocationTotal(rawHoldings), [rawHoldings]);
  const holdings = rawHoldings ?? [];
  const unpriced = unpricedCount(holdings);

  // Matches the Portfolio page: money and returns hide, allocation percentages
  // don't — they're a ratio of the account to itself and leak nothing.
  const secret = (node) => (hidden ? '••••••' : node);

  // Realized gains may come from closed positions, so holdings alone miss currencies.
  const currencies = currencyList(holdings.map((h) => h.currency), realized?.currencies);
  const currency = currencies.length === 1 ? currencies[0] : null;
  const mixedCurrency = currencies.length > 1;

  // No percentage: uninvested cash isn't tracked, so any rate would overstate it.
  const totalGains =
    summary?.return_abs != null && realized?.lifetime_realized != null
      ? Number(summary.return_abs) + Number(realized.lifetime_realized)
      : null;

  // API returns trades oldest-first.
  const recentTrades = useMemo(() => [...trades].reverse(), [trades]);

  return (
    <PageLayout>
      {showSettings && account && (
        <AccountModal
          account={account}
          onCancel={() => setShowSettings(false)}
          onSaved={() => {
            setShowSettings(false);
            loadDetails();
          }}
        />
      )}
      {showActivity && (
        <ActivityModal
          trades={recentTrades}
          accountName={account ? accountLabel(account) : 'Account'}
          onClose={() => setShowActivity(false)}
          secret={secret}
        />
      )}
      <div className="account-details">
        <button type="button" className="account-details__back" onClick={() => navigate('/portfolio')}>
          <ArrowLeft size={16} />
          <span>Portfolio</span>
        </button>

        {notFound ? (
          <div className="account-details__empty account-details__empty--card">
            <p>This account doesn’t exist or isn’t yours.</p>
          </div>
        ) : (
          <>
            <header className="account-details__header">
              <div className="account-details__title-row">
                <h1 className="account-details__title">
                  {account ? accountLabel(account) : '—'}
                </h1>
                {account?.name && account?.type && (
                  <span className="account-details__type">{account.type}</span>
                )}
                {account && (
                  <button
                    type="button"
                    className="account-details__settings"
                    onClick={() => setShowSettings(true)}
                    aria-label="Account settings"
                  >
                    <Settings size={16} />
                  </button>
                )}
              </div>
              <div className="account-details__value-row">
                <span className="account-details__value">
                  {detailsLoading ? '—' : secret(formatMoney(summary?.value ?? 0))}
                </span>
                {!detailsLoading && currency && (
                  <span className="account-details__currency">{currency}</span>
                )}
                <button
                  type="button"
                  className="account-details__eye"
                  onClick={() => setHidden((h) => !h)}
                  aria-label={hidden ? 'Show balance' : 'Hide balance'}
                >
                  {hidden ? <Eye size={18} /> : <EyeOff size={18} />}
                </button>
              </div>
              {!detailsLoading && (
                <Link
                  className={`account-details__pnl account-details__pnl--${changeClass(totalGains)}`}
                  to={`/portfolio/insights?account=${id}`}
                >
                  <span className="account-details__pnl-figure">
                    {totalGains == null
                      ? 'Performance insights'
                      : hidden
                        ? '••••••'
                        : `${formatSignedMoney(totalGains)} all time`}
                  </span>
                  <ArrowRight size={15} className="account-details__pnl-arrow" />
                </Link>
              )}
            </header>

            <div className="account-details__top">
              <section className="account-details__allocation-card">
                <h2 className="account-details__section-title">Allocation</h2>
                <DonutChart
                  slices={slices}
                  centerValue={secret(formatMoney(allocated))}
                  centerCaption="Allocated"
                  formatValue={(v) => (hidden ? '••••' : formatMoney(v))}
                  onSelect={(symbol) => navigate(`/symbol/${encodeURIComponent(symbol)}`)}
                  loading={detailsLoading}
                  emptyLabel="No open positions"
                />
                {unpriced > 0 && (
                  <p className="account-details__note">
                    {unpriced} holding{unpriced === 1 ? '' : 's'} excluded — no price available.
                  </p>
                )}
                {mixedCurrency && (
                  <p className="account-details__note">
                    Totals are summed across currencies without conversion.
                  </p>
                )}
              </section>

              <section className="account-details__activity-card">
                <div className="account-details__activity-inner">
                  <div className="account-details__activity-header">
                    <h2 className="account-details__section-title">Recent activity</h2>
                    {recentTrades.length > 0 && (
                      <button
                        type="button"
                        className="account-details__expand"
                        onClick={() => setShowActivity(true)}
                        aria-label="Open full activity table"
                      >
                        <Maximize2 size={15} />
                      </button>
                    )}
                  </div>
                  {tradesLoading ? (
                    <p className="account-details__activity-empty">Loading activity…</p>
                  ) : recentTrades.length === 0 ? (
                    <p className="account-details__activity-empty">No trades in this account yet.</p>
                  ) : (
                    <ul className="account-details__activity-list">
                      {recentTrades.map((t) => (
                        <li key={t.id}>
                          <button
                            type="button"
                            className="account-details__activity"
                            onClick={() => navigate(`/symbol/${encodeURIComponent(t.symbol)}`)}
                          >
                            <span
                              className={`account-details__side account-details__side--${t.side}`}
                            >
                              {t.side === 'buy' ? 'Buy' : 'Sell'}
                            </span>
                            <span className="account-details__activity-ticker">{t.symbol}</span>
                            <span className="account-details__activity-value">
                              {/* DECIMAL columns arrive as strings. */}
                              {secret(formatMoney(Number(t.quantity) * Number(t.price)))}
                            </span>
                            <span className="account-details__activity-date">
                              {activityDate(t.traded_at)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>

            <section className="account-details__holdings">
              <h2 className="account-details__section-title">Holdings</h2>
              {detailsLoading ? (
                <p className="account-details__empty">Loading holdings…</p>
              ) : (
                <HoldingsTable
                  holdings={holdings}
                  totalValue={summary?.value ?? 0}
                  navigate={navigate}
                  secret={secret}
                />
              )}
            </section>
          </>
        )}
      </div>
    </PageLayout>
  );
}

export default AccountDetails;
