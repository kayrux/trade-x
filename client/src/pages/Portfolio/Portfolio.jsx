import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, ChevronRight, Landmark, Wallet, Plus } from 'lucide-react';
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
  formatQty,
  changeClass,
  allocationSlices,
  allocationTotal,
  unpricedCount,
  currencyList,
} from './portfolioFormat';
import './Portfolio.css';

function Portfolio() {
  const navigate = useNavigate();
  const { showSnackbar } = useSnackbar();

  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const [realized, setRealized] = useState(null);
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
    fetchPortfolioRealized()
      .then((data) => !cancelled && setRealized(data))
      .catch((err) => {
        if (cancelled) return;
        setRealized(null);
        reportError(err);
      });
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
  // Biggest position first, so the list reads in the donut's slice order.
  const rankedHoldings = useMemo(
    () => [...(rawHoldings ?? [])].sort((a, b) => (b.market_value ?? 0) - (a.market_value ?? 0)),
    [rawHoldings],
  );

  const secret = (node) => (hidden ? '••••••' : node);
  const hasAccounts = !summaryLoading && accounts.length > 0;
  // Realized gains may come from closed positions, so holdings alone miss currencies.
  const currencies = currencyList(holdings.map((h) => h.currency), realized?.currencies);
  const currency = currencies.length === 1 ? currencies[0] : null;
  const mixedCurrency = currencies.length > 1;

  // No percentage: uninvested cash isn't tracked, so any rate would overstate it.
  const totalGains =
    summary?.return_abs != null && realized?.lifetime_realized != null
      ? Number(summary.return_abs) + Number(realized.lifetime_realized)
      : null;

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
            {!summaryLoading && currency && (
              <span className="portfolio__currency">{currency}</span>
            )}
            <button
              type="button"
              className="portfolio__eye"
              onClick={() => setHidden((h) => !h)}
              aria-label={hidden ? 'Show balance' : 'Hide balance'}
            >
              {hidden ? <Eye size={18} /> : <EyeOff size={18} />}
            </button>
          </div>
          {!summaryLoading && (
            <Link
              className={`portfolio__pnl portfolio__pnl--${changeClass(totalGains)}`}
              to="/portfolio/insights"
            >
              <span className="portfolio__pnl-figure">
                {totalGains == null
                  ? 'Performance insights'
                  : hidden
                    ? '••••••'
                    : `${formatSignedMoney(totalGains)} all time`}
              </span>
              <ArrowRight size={15} className="portfolio__pnl-arrow" />
            </Link>
          )}
        </header>

        {hasAccounts && (
          <>
            <div className="portfolio__top">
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

              <section className="portfolio__holdings-card">
                {/* Lifted out of flow so the list's length can't stretch the
                    row — the allocation card sets the height and this scrolls
                    inside it. See the stylesheet. */}
                <div className="portfolio__holdings-inner">
                  <h2 className="portfolio__section-title">Holdings</h2>
                  {rankedHoldings.length === 0 ? (
                    <p className="portfolio__holdings-empty">No open positions.</p>
                  ) : (
                    <ul className="portfolio__holdings-list">
                      {rankedHoldings.map((h) => (
                        <li key={h.symbol}>
                          <button
                            type="button"
                            className="portfolio__holding"
                            onClick={() => navigate(`/symbol/${encodeURIComponent(h.symbol)}`)}
                          >
                            <span className="portfolio__holding-name">
                              <span className="portfolio__holding-ticker">{h.symbol}</span>
                              <span className="portfolio__holding-qty">
                                {formatQty(h.quantity)} share{h.quantity === 1 ? '' : 's'}
                              </span>
                            </span>
                            <span className="portfolio__holding-prices">
                              <span className="portfolio__holding-price">
                                {h.price != null ? formatMoney(h.price) : '—'}
                              </span>
                              <span className="portfolio__holding-avg">
                                Avg {h.avg_cost != null ? formatMoney(h.avg_cost) : '—'}
                              </span>
                            </span>
                            <span className="portfolio__holding-figures">
                              <span className="portfolio__holding-value">
                                {h.market_value != null ? secret(formatMoney(h.market_value)) : '—'}
                              </span>
                              {h.return_pct != null && (
                                <span
                                  className={`portfolio__holding-return portfolio__holding-return--${changeClass(
                                    h.return_abs,
                                  )}`}
                                >
                                  {formatPercent(h.return_pct)}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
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
