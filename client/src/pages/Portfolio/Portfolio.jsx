import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ChevronRight, Landmark, Wallet, Plus } from 'lucide-react';
import PageLayout from '../../components/layouts/PageLayout/PageLayout';
import DonutChart from '../../components/ui/DonutChart/DonutChart';
import AccountModal from '../../components/ui/AccountModal/AccountModal';
import { fetchPortfolioSummary, fetchPortfolioRealized } from '../../lib/api/portfolio';
import { useSnackbar } from '../../context/SnackbarContext';
import { accountLabel } from '../../context/AccountContext';
import {
  formatMoney,
  formatSignedMoney,
  formatPercent,
  changeClass,
  allocationSlices,
  allocationTotal,
  unpricedCount,
  currentMonthUTC,
} from './portfolioFormat';
import './Portfolio.css';

function Portfolio() {
  const navigate = useNavigate();
  const { showSnackbar } = useSnackbar();

  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  // Only the two headline figures live here now — the calendar and the per-symbol
  // table moved to Performance Insights — so this page never leaves the live
  // year and fetches it once.
  const [realized, setRealized] = useState(null);
  const [realizedLoading, setRealizedLoading] = useState(true);

  const [hidden, setHidden] = useState(false);
  const [showNewAccount, setShowNewAccount] = useState(false);

  const reportError = useCallback(
    (err) => showSnackbar({ message: err?.message || 'Something went wrong', variant: 'error' }),
    [showSnackbar],
  );

  const loadSummary = useCallback(() => {
    setSummaryLoading(true);
    return fetchPortfolioSummary()
      .then((data) => setSummary(data))
      .catch((err) => reportError(err))
      .finally(() => setSummaryLoading(false));
  }, [reportError]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    let cancelled = false;
    setRealizedLoading(true);
    fetchPortfolioRealized()
      .then((data) => !cancelled && setRealized(data))
      .catch((err) => {
        if (cancelled) return;
        setRealized(null);
        reportError(err);
      })
      .finally(() => !cancelled && setRealizedLoading(false));
    return () => { cancelled = true; };
  }, [reportError]);

  const accounts = summary?.accounts ?? [];
  const totalValue = summary?.total_value ?? 0;

  // Memoised on the raw field: a `?? []` fallback would be a fresh array every
  // render and defeat the memo.
  const rawHoldings = summary?.holdings;
  const slices = useMemo(() => allocationSlices(rawHoldings), [rawHoldings]);
  const allocated = useMemo(() => allocationTotal(rawHoldings), [rawHoldings]);
  const holdings = rawHoldings ?? [];
  const unpriced = unpricedCount(holdings);

  const secret = (node) => (hidden ? '••••••' : node);
  const hasAccounts = !summaryLoading && accounts.length > 0;
  // Totals mix currencies without converting, so only say so when more than one
  // is actually in play.
  const mixedCurrency =
    (realized?.currencies?.length ?? 0) > 1 ||
    new Set(holdings.map((h) => h.currency).filter(Boolean)).size > 1;

  const monthRealized = realized?.by_month?.find((m) => m.month === currentMonthUTC())?.realized;

  return (
    <PageLayout>
      {showNewAccount && (
        <AccountModal
          onCancel={() => setShowNewAccount(false)}
          onSaved={() => {
            setShowNewAccount(false);
            loadSummary();
          }}
        />
      )}
      <div className="portfolio">
        <header className="portfolio__header">
          <h1 className="portfolio__title">Portfolio</h1>
          <div className="portfolio__value-row">
            <span className="portfolio__value">
              {summaryLoading ? '—' : secret(formatMoney(totalValue))}
            </span>
            <button
              type="button"
              className="portfolio__eye"
              onClick={() => setHidden((h) => !h)}
              aria-label={hidden ? 'Show balance' : 'Hide balance'}
            >
              {hidden ? <Eye size={18} /> : <EyeOff size={18} />}
            </button>
          </div>
          {!summaryLoading && summary?.return_abs != null && (
            <div className={`portfolio__change portfolio__change--${changeClass(summary.return_abs)}`}>
              {hidden
                ? '••••••'
                : `${formatSignedMoney(summary.return_abs)}${
                    summary.return_pct != null ? ` (${formatPercent(summary.return_pct)})` : ''
                  } all time`}
            </div>
          )}
        </header>

        {hasAccounts && (
          <>
            <div className="portfolio__top">
              <section className="portfolio__stats">
                <div className="portfolio__stat">
                  <span className="portfolio__stat-label">Realized this month</span>
                  <span
                    className={`portfolio__stat-value portfolio__stat-value--${changeClass(
                      monthRealized,
                    )}`}
                  >
                    {realizedLoading || !realized
                      ? '—'
                      : secret(formatSignedMoney(monthRealized ?? 0))}
                  </span>
                </div>
                <div className="portfolio__stat">
                  <span className="portfolio__stat-label">Realized gains YTD</span>
                  <span
                    className={`portfolio__stat-value portfolio__stat-value--${changeClass(
                      realized?.realized,
                    )}`}
                  >
                    {realizedLoading || !realized
                      ? '—'
                      : secret(formatSignedMoney(realized.realized))}
                  </span>
                </div>
                <div className="portfolio__stat">
                  <span className="portfolio__stat-label">Unrealized gains</span>
                  <span
                    className={`portfolio__stat-value portfolio__stat-value--${changeClass(
                      summary?.return_abs,
                    )}`}
                  >
                    {secret(formatSignedMoney(summary?.return_abs))}
                  </span>
                </div>
                <Link className="portfolio__link portfolio__stats-link" to="/portfolio/insights">
                  Performance insights →
                </Link>
              </section>

              <section className="portfolio__allocation-card">
                <h2 className="portfolio__section-title">Allocation</h2>
                <DonutChart
                  slices={slices}
                  centerValue={secret(formatMoney(allocated))}
                  centerCaption="Allocated"
                  formatValue={(v) => (hidden ? '••••' : formatMoney(v))}
                  onSelect={(symbol) => navigate(`/symbol/${encodeURIComponent(symbol)}`)}
                  loading={summaryLoading}
                  emptyLabel="No open positions"
                />
                {/* The donut's total can sit below the headline value when a
                    symbol has no price; say so rather than letting a position
                    quietly vanish from the allocation. */}
                {unpriced > 0 && (
                  <p className="portfolio__note">
                    {unpriced} holding{unpriced === 1 ? '' : 's'} excluded — no price available.
                  </p>
                )}
                {mixedCurrency && (
                  <p className="portfolio__note">
                    Totals are summed across currencies without conversion.
                  </p>
                )}
              </section>
            </div>

          </>
        )}

        <section className="portfolio__accounts">
          <div className="portfolio__section-header">
            <h2 className="portfolio__section-title">Accounts</h2>
            {hasAccounts && (
              <button
                type="button"
                className="portfolio__new-account"
                onClick={() => setShowNewAccount(true)}
              >
                <Plus size={16} />
                <span>New account</span>
              </button>
            )}
          </div>

          {summaryLoading ? (
            <div className="portfolio__account-row portfolio__account-row--skeleton" aria-hidden="true">
              <span className="portfolio__skel" />
            </div>
          ) : accounts.length === 0 ? (
            <div className="portfolio__empty">
              <Wallet size={28} />
              <p>No investment accounts yet.</p>
              <span>Create an account (TFSA, RRSP, …) to start tracking your holdings.</span>
              <button
                type="button"
                className="portfolio__new-account portfolio__new-account--empty"
                onClick={() => setShowNewAccount(true)}
              >
                <Plus size={16} />
                <span>New account</span>
              </button>
            </div>
          ) : (
            accounts.map((a) => (
              <button
                key={a.id}
                type="button"
                className="portfolio__account-row"
                onClick={() => navigate(`/account-details/${a.id}`)}
              >
                <span className="portfolio__account-icon">
                  <Landmark size={18} />
                </span>
                <div className="portfolio__account-name">
                  <span className="portfolio__account-title">{accountLabel(a)}</span>
                  {a.name && a.type && <span className="portfolio__account-type">{a.type}</span>}
                </div>
                <div className="portfolio__account-figures">
                  <span className="portfolio__account-value">
                    {secret(formatMoney(a.value))}
                  </span>
                  {a.return_pct != null && (
                    <span className={`portfolio__account-return portfolio__account-return--${changeClass(a.return_abs)}`}>
                      {hidden ? '••••' : `${formatPercent(a.return_pct)} all time`}
                    </span>
                  )}
                </div>
                <ChevronRight size={18} className="portfolio__account-chevron" />
              </button>
            ))
          )}
        </section>
      </div>
    </PageLayout>
  );
}

export default Portfolio;
