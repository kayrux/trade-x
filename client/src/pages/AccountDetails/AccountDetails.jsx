import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Settings, Eye, EyeOff } from 'lucide-react';
import PageLayout from '../../components/layouts/PageLayout/PageLayout';
import DonutChart from '../../components/ui/DonutChart/DonutChart';
import AccountModal from '../../components/ui/AccountModal/AccountModal';
import { fetchAccountDetails, fetchAccountRealized } from '../../lib/api/portfolio';
import { useSnackbar } from '../../context/SnackbarContext';
import { accountLabel } from '../../context/AccountContext';
import {
  formatMoney,
  formatSignedMoney,
  formatPercent,
  formatQty,
  changeClass,
  allocationSlices,
  allocationTotal,
  unpricedCount,
  currentMonthUTC,
} from '../Portfolio/portfolioFormat';
import './AccountDetails.css';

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
  const [hidden, setHidden] = useState(false);

  // See Portfolio.jsx — only the headline figures are left here, so the live
  // year is fetched once and never paged.
  const [realized, setRealized] = useState(null);
  const [realizedLoading, setRealizedLoading] = useState(true);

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
    setRealizedLoading(true);
    fetchAccountRealized(id)
      .then((data) => !cancelled && setRealized(data))
      .catch((err) => {
        if (cancelled) return;
        setRealized(null);
        if (err?.status !== 404) reportError(err);
      })
      .finally(() => !cancelled && setRealizedLoading(false));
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

  const monthRealized = realized?.by_month?.find((m) => m.month === currentMonthUTC())?.realized;
  const mixedCurrency =
    (realized?.currencies?.length ?? 0) > 1 ||
    new Set(holdings.map((h) => h.currency).filter(Boolean)).size > 1;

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
                <button
                  type="button"
                  className="account-details__eye"
                  onClick={() => setHidden((h) => !h)}
                  aria-label={hidden ? 'Show balance' : 'Hide balance'}
                >
                  {hidden ? <Eye size={18} /> : <EyeOff size={18} />}
                </button>
              </div>
              {!detailsLoading && summary?.return_abs != null && (
                <div className={`account-details__change account-details__change--${changeClass(summary.return_abs)}`}>
                  {hidden
                    ? '••••••'
                    : `${formatSignedMoney(summary.return_abs)}${
                        summary.return_pct != null ? ` (${formatPercent(summary.return_pct)})` : ''
                      } all time`}
                </div>
              )}
            </header>

            <div className="account-details__top">
              <section className="account-details__stats">
                <div className="account-details__stat">
                  <span className="account-details__stat-label">Realized this month</span>
                  <span
                    className={`account-details__stat-value account-details__stat-value--${changeClass(
                      monthRealized,
                    )}`}
                  >
                    {realizedLoading || !realized
                      ? '—'
                      : secret(formatSignedMoney(monthRealized ?? 0))}
                  </span>
                </div>
                <div className="account-details__stat">
                  <span className="account-details__stat-label">Realized gains YTD</span>
                  <span
                    className={`account-details__stat-value account-details__stat-value--${changeClass(
                      realized?.realized,
                    )}`}
                  >
                    {realizedLoading || !realized
                      ? '—'
                      : secret(formatSignedMoney(realized.realized))}
                  </span>
                </div>
                <div className="account-details__stat">
                  <span className="account-details__stat-label">Unrealized gains</span>
                  <span
                    className={`account-details__stat-value account-details__stat-value--${changeClass(
                      summary?.return_abs,
                    )}`}
                  >
                    {secret(formatSignedMoney(summary?.return_abs))}
                  </span>
                </div>
                <Link
                  className="account-details__stats-link"
                  to={`/portfolio/insights?account=${id}`}
                >
                  Performance insights →
                </Link>
              </section>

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
