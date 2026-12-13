import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import PageLayout from '../../components/layouts/PageLayout/PageLayout';
import ResolutionSwitcher from '../../components/ui/ResolutionSwitcher/ResolutionSwitcher';
import { fetchPortfolioRealized, fetchAccountRealized } from '../../lib/api/portfolio';
import { useSnackbar } from '../../context/SnackbarContext';
import { useAccounts, accountLabel } from '../../context/AccountContext';
import RealizedCalendar from '../Portfolio/RealizedCalendar';
import RealizedGainsTable from '../Portfolio/RealizedGainsTable';
import {
  formatSignedMoney,
  changeClass,
  currentYear,
  currentMonthUTC,
  cursorForYear,
  yearOptions,
  monthLabel,
  toCents,
} from '../Portfolio/portfolioFormat';
import './PerformanceInsights.css';

const ALL = 'all';

// Realized P&L — the daily calendar and the per-symbol table — for the whole
// portfolio or one account at a time. Both figures used to sit on the Portfolio
// and Account Details pages; they live here so each account can be read on its
// own without leaving the page.
function PerformanceInsights() {
  const navigate = useNavigate();
  const { showSnackbar } = useSnackbar();
  const { accounts, loading: accountsLoading } = useAccounts();
  const [searchParams, setSearchParams] = useSearchParams();

  // The tab is the account id, or ALL. Driven by the URL so an account page can
  // link straight to its own tab. A linked id is trusted until the list lands —
  // otherwise every deep link spends a portfolio-wide request before switching.
  // An id that turns out not to exist answers 404 and falls back here.
  const requested = searchParams.get('account');
  const scope =
    requested && (accountsLoading || accounts.some((a) => a.id === requested)) ? requested : ALL;

  const [view, setView] = useState('Month');
  const [cursor, setCursor] = useState(() => ({
    year: currentYear(),
    month: currentMonthUTC(),
  }));
  // Tagged with the scope it was fetched for, so a tab switch can't paint one
  // account's gains under another's name while the next request is in flight.
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);

  const reportError = useCallback(
    (err) => showSnackbar({ message: err?.message || 'Something went wrong', variant: 'error' }),
    [showSnackbar],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const request =
      scope === ALL
        ? fetchPortfolioRealized(cursor.year)
        : fetchAccountRealized(scope, cursor.year);
    request
      .then((data) => !cancelled && setResult({ scope, data }))
      .catch((err) => {
        if (cancelled) return;
        setResult(null);
        if (err?.status !== 404) reportError(err);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [scope, cursor.year, reportError]);

  const selectScope = (next) => {
    setSearchParams(next === ALL ? {} : { account: next }, { replace: true });
  };

  const secret = (node) => (hidden ? '••••••' : node);

  const realized = result?.scope === scope ? result.data : null;
  // The payload carries the year it was built for, so this also covers the frame
  // after a cross-year page where the grid would otherwise paint the wrong days.
  const stale = !realized || realized.year !== cursor.year;
  // An older server answers this route without the calendar buckets; that's an
  // empty calendar, not a pending one.
  const byDay = stale ? undefined : realized.by_day ?? [];
  const byMonth = stale ? undefined : realized.by_month ?? [];

  // Always the server's own figure for the period on screen, never a sum of the
  // rendered cells — so the headline can't disagree with the grid.
  const periodTotal = (() => {
    if (!realized) return null;
    if (view === 'All time') return realized.lifetime_realized ?? null;
    if (stale) return null;
    if (view === 'Year') return realized.realized;
    return byMonth.find((m) => m.month === cursor.month)?.realized ?? 0;
  })();

  const periodLabel =
    view === 'All time' ? 'All time' : view === 'Year' ? String(cursor.year) : monthLabel(cursor);
  const scopeLabel =
    scope === ALL ? 'All accounts' : accountLabel(accounts.find((a) => a.id === scope));

  const nothingEver = !loading && realized && (realized.years?.length ?? 0) === 0;

  return (
    <PageLayout>
      <div className="insights">
        <button type="button" className="insights__back" onClick={() => navigate('/portfolio')}>
          <ArrowLeft size={16} />
          <span>Portfolio</span>
        </button>

        <header className="insights__header">
          <h1 className="insights__title">Performance insights</h1>
          <div className="insights__value-row">
            <span
              className={`insights__value insights__value--${changeClass(
                periodTotal == null ? null : toCents(periodTotal),
              )}`}
            >
              {periodTotal == null ? '—' : secret(formatSignedMoney(toCents(periodTotal)))}
            </span>
            <button
              type="button"
              className="insights__eye"
              onClick={() => setHidden((h) => !h)}
              aria-label={hidden ? 'Show amounts' : 'Hide amounts'}
            >
              {hidden ? <Eye size={18} /> : <EyeOff size={18} />}
            </button>
          </div>
          <span className="insights__caption">
            Realized P&amp;L · {scopeLabel} · {periodLabel}
          </span>
        </header>

        {accounts.length > 0 && (
          <div className="insights__tabs" role="tablist" aria-label="Account">
            <button
              type="button"
              role="tab"
              aria-selected={scope === ALL}
              className={`insights__tab${scope === ALL ? ' insights__tab--active' : ''}`}
              onClick={() => selectScope(ALL)}
            >
              All accounts
            </button>
            {accounts.map((a) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={scope === a.id}
                className={`insights__tab${scope === a.id ? ' insights__tab--active' : ''}`}
                onClick={() => selectScope(a.id)}
              >
                {accountLabel(a)}
              </button>
            ))}
          </div>
        )}

        <section className="insights__card">
          <h2 className="insights__section-title">Daily P&amp;L</h2>
          {nothingEver ? (
            <div className="insights__empty">
              <p>No realized gains yet.</p>
              <span>Record a sell and the day it closed will show up here.</span>
            </div>
          ) : (
            <RealizedCalendar
              view={view}
              onViewChange={setView}
              cursor={cursor}
              onCursorChange={setCursor}
              byDay={byDay}
              byMonth={byMonth}
              byYear={realized?.by_year}
              years={realized?.years}
              loading={loading || stale}
              secret={secret}
            />
          )}
          {realized?.currencies?.length > 1 && (
            <p className="insights__note">
              Totals are summed across currencies without conversion.
            </p>
          )}
        </section>

        <section className="insights__card">
          <div className="insights__section-header">
            <h2 className="insights__section-title">Realized gains</h2>
            <ResolutionSwitcher
              resolution={String(cursor.year)}
              onChange={(value) => setCursor(cursorForYear(Number(value)))}
              options={yearOptions(realized?.years)}
            />
          </div>
          <RealizedGainsTable
            rows={realized?.by_symbol ?? []}
            loading={loading}
            year={cursor.year}
            secret={secret}
          />
        </section>
      </div>
    </PageLayout>
  );
}

export default PerformanceInsights;
