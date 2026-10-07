import { API_BASE_URL } from '../constants/index';
import { authFetch, throwFromResponse } from './auth';

// Every /portfolio route requires auth and is scoped to the caller, so all of
// these go through authFetch. Values are already summed server-side; the client
// only formats them.

// { total_value, cost_basis, return_abs, return_pct, accounts: [...],
//   holdings: [...] } — holdings is one row per ticker, merged across accounts
export async function fetchPortfolioSummary() {
  const res = await authFetch(`${API_BASE_URL}/portfolio/summary`);
  if (!res.ok) await throwFromResponse(res, 'Could not load portfolio');
  return res.json();
}

// { range, series: [{ date, value }] } summed across all accounts
export async function fetchPortfolioHistory(range) {
  const params = new URLSearchParams({ range });
  const res = await authFetch(`${API_BASE_URL}/portfolio/history?${params}`);
  if (!res.ok) await throwFromResponse(res, 'Could not load portfolio history');
  return res.json();
}

// { year, years, realized, ytd_realized, lifetime_realized, currencies,
//   by_symbol, by_day, by_month, by_year } across all accounts. Omitting year
//   means the current one. by_day/by_month cover the selected year; by_year
//   covers every year, so the All-time calendar needs no second request.
export async function fetchPortfolioRealized(year) {
  const query = year != null ? `?${new URLSearchParams({ year })}` : '';
  const res = await authFetch(`${API_BASE_URL}/portfolio/realized${query}`);
  if (!res.ok) await throwFromResponse(res, 'Could not load realized gains');
  return res.json();
}

// A missing/foreign account answers 404; surface it with a status the page can
// branch on (throwFromResponse only tags 401/403).
function notFound(message) {
  const err = new Error(message);
  err.status = 404;
  return err;
}

// { account, summary, holdings: [...] } for one account
export async function fetchAccountDetails(accountId) {
  const res = await authFetch(`${API_BASE_URL}/portfolio/accounts/${accountId}`);
  if (res.status === 404) throw notFound('Account not found');
  if (!res.ok) await throwFromResponse(res, 'Could not load account');
  return res.json();
}

// { range, series: [{ date, value }] } for one account
export async function fetchAccountHistory(accountId, range) {
  const params = new URLSearchParams({ range });
  const res = await authFetch(`${API_BASE_URL}/portfolio/accounts/${accountId}/history?${params}`);
  if (res.status === 404) throw notFound('Account not found');
  if (!res.ok) await throwFromResponse(res, 'Could not load account history');
  return res.json();
}

// Same shape as fetchPortfolioRealized, scoped to one account.
export async function fetchAccountRealized(accountId, year) {
  const query = year != null ? `?${new URLSearchParams({ year })}` : '';
  const res = await authFetch(`${API_BASE_URL}/portfolio/accounts/${accountId}/realized${query}`);
  if (res.status === 404) throw notFound('Account not found');
  if (!res.ok) await throwFromResponse(res, 'Could not load realized gains');
  return res.json();
}
