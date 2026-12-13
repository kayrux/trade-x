// Formatting + small derivations shared by the Portfolio and Account Details
// pages. Kept here (not in lib/utils, per the folder rule) since it's page-local.

export const RANGES = ['1W', '1M', '3M', '6M', 'YTD', '1Y', 'ALL'];

// Suffix under the header change figure, phrased for the selected range. This is
// a change in market value over the window (which includes deposits), not a pure
// time-weighted return — worded neutrally to avoid overclaiming.
export function rangeSubtitle(range) {
  switch (range) {
    case '1W': return 'past week';
    case '1M': return 'past month';
    case '3M': return 'past 3 months';
    case '6M': return 'past 6 months';
    case 'YTD': return 'this year';
    case '1Y': return 'past year';
    case 'ALL': return 'all time';
    default: return '';
  }
}

const moneyFmt = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `$${moneyFmt.format(n)}`;
}

export function formatSignedMoney(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '−' : '+';
  return `${sign}$${moneyFmt.format(Math.abs(n))}`;
}

export function formatPercent(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '−' : '+';
  return `${sign}${Math.abs(n).toFixed(2)}%`;
}

export function formatQty(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return String(Number(n.toFixed(6)));
}

// up / down / flat, for the pos/neg color classes.
export function changeClass(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n === 0) return 'flat';
  return n > 0 ? 'up' : 'down';
}

// Rebases a raw {date, value, invested} series so contributions (buys, net of
// sells) are treated as capital present from the start rather than as gains.
//
// A new buy adds equally to market value and to `invested`, so plotting raw
// value would step up on every deposit and read as a gain (a first buy would
// look like +∞%). We instead plot value + (investedLast − invested): each day is
// lifted by the contributions made *after* it, so deposits cause no jump and only
// market movement moves the line. The final point is unchanged (investedLast −
// investedLast = 0), so the chart still ends at the real current value.
//
// A window reaching past the first trade opens on an empty day (value 0,
// invested 0), which this lifts to investedLast — so the series baselines at what
// was paid rather than at the first day's close.
export function adjustedSeries(series) {
  if (!series || !series.length) return [];
  const investedLast = Number(series[series.length - 1].invested ?? 0);
  return series.map((p) => ({
    date: p.date,
    value: Number(p.value) + (investedLast - Number(p.invested ?? 0)),
  }));
}

// Change over a value series: last vs first point. Returns null when there's
// nothing to compare or the baseline is zero.
export function seriesChange(series) {
  if (!series || series.length < 2) return null;
  const first = Number(series[0].value);
  const last = Number(series[series.length - 1].value);
  if (!Number.isFinite(first) || !Number.isFinite(last) || first === 0) return null;
  const abs = last - first;
  return { abs, pct: (abs / first) * 100 };
}

// How many distinct hues variables.css defines; an extra category folds into
// "Other" rather than getting a generated colour.
export const MAX_SLICES = 7;

// The allocation denominator: only the holdings that actually carry a market
// value. A symbol with neither a quote nor a candle close prices as null, and
// summarize() skips it server-side — so the donut must skip it too, or its
// percentages wouldn't add up to its own total.
export function allocationTotal(holdings) {
  if (!holdings) return 0;
  return holdings.reduce((sum, h) => (h.market_value != null ? sum + h.market_value : sum), 0);
}

export function currencyList(...lists) {
  const seen = new Set();
  for (const list of lists) {
    for (const code of list ?? []) if (code) seen.add(code);
  }
  return [...seen].sort();
}

export function unpricedCount(holdings) {
  if (!holdings) return 0;
  return holdings.filter((h) => h.market_value == null).length;
}

// Holdings → donut slices, largest first, with the tail folded into "Other".
//
// Percentages are rounded here rather than in the chart so the donut and its
// legend can't disagree. Largest-remainder: round each down to 1dp, then hand
// the leftover to the biggest slices one tenth at a time — per-slice toFixed
// alone lands on 99.9% or 100.1%.
export function allocationSlices(holdings, { maxSlices = MAX_SLICES } = {}) {
  const priced = (holdings ?? []).filter((h) => h.market_value != null && h.market_value > 0);
  const total = priced.reduce((sum, h) => sum + h.market_value, 0);
  if (!priced.length || total <= 0) return [];

  const sorted = [...priced].sort((a, b) => b.market_value - a.market_value);

  // Fold as soon as there are more holdings than palette slots. The ceiling is
  // how many hues variables.css defines, not a layout preference — an extra
  // named slice would ask for a --color-chart-* that doesn't exist and render
  // with no stroke at all.
  let slices;
  if (sorted.length > maxSlices) {
    const tail = sorted.slice(maxSlices);
    slices = [
      ...sorted.slice(0, maxSlices).map((h) => ({
        key: h.symbol,
        label: h.symbol,
        name: h.name,
        value: h.market_value,
      })),
      {
        key: '__other',
        label: 'Other',
        name: `${tail.length} smaller holding${tail.length === 1 ? '' : 's'}`,
        value: tail.reduce((sum, h) => sum + h.market_value, 0),
        count: tail.length,
      },
    ];
  } else {
    slices = sorted.map((h) => ({
      key: h.symbol,
      label: h.symbol,
      name: h.name,
      value: h.market_value,
    }));
  }

  const tenths = slices.map((s) => Math.floor((s.value / total) * 1000));
  let leftover = 1000 - tenths.reduce((a, b) => a + b, 0);
  for (let i = 0; leftover > 0; i = (i + 1) % tenths.length, leftover--) tenths[i] += 1;

  return slices.map((s, i) => ({
    ...s,
    pct: tenths[i] / 10,
    // By rank, so the biggest slice is always slot 1 and the legend reads in
    // palette order. Hashing the ticker would keep colours stable across pages
    // but regularly puts near-identical hues side by side.
    colorIndex: s.key === '__other' ? null : i + 1,
  }));
}

// The UTC year, matching how the server buckets realized events — a local year
// would disagree with it for part of Jan 1.
export function currentYear() {
  return new Date().getUTCFullYear();
}

// Years for the picker pills, newest first and capped so the row can't overflow.
export function yearOptions(years, max = 6) {
  const known = [...new Set([...(years ?? []), currentYear()])].sort((a, b) => b - a);
  return known.slice(0, max).map(String);
}

// --- Calendar ---------------------------------------------------------------
//
// Realized events are keyed by UTC day, so every day identity here is a UTC
// 'YYYY-MM-DD' string and every human-readable date is formatted from that
// string. Months are 1-indexed throughout to match the key; the conversion to
// JS's 0-indexed months happens only inside Date.UTC.

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// Monday-first, matching the grid. Markets are shut on weekends, so the last two
// are only used when a trade was actually dated on one.
export const WEEKDAY_SHORT = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export function currentMonthUTC() {
  return new Date().getUTCMonth() + 1;
}

export function todayKeyUTC() {
  const now = new Date();
  return dayKey(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
}

export function monthLabel({ year, month }) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

// Day 0 of the next month is the last day of this one, which handles leap
// February and December without a special case.
export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// getUTCDay() is Sunday-indexed; the grid starts on Monday.
export function mondayIndex(utcDay) {
  return (utcDay + 6) % 7;
}

// Built from the parts rather than via toISOString() so no timezone can shift it.
export function dayKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isWeekendKey(key) {
  const d = new Date(`${key}T00:00:00Z`).getUTCDay();
  return d === 0 || d === 6;
}

// Month arithmetic as a single index, so a year rollover needs no branch.
export function shiftMonth({ year, month }, delta) {
  const i = year * 12 + (month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

const cursorIndex = ({ year, month }) => year * 12 + (month - 1);

// Navigation is bounded by the data: back to January of the earliest year with a
// sale, forward to the current month (nothing can be realized in the future).
// Clamping mid-year at the earliest *month* would feel broken, so the floor is
// that year's January.
export function cursorBounds(years) {
  const known = (years ?? []).length ? years : [currentYear()];
  return {
    min: { year: Math.min(...known), month: 1 },
    max: { year: currentYear(), month: currentMonthUTC() },
  };
}

export function clampCursor(cursor, years) {
  const { min, max } = cursorBounds(years);
  if (cursorIndex(cursor) < cursorIndex(min)) return min;
  if (cursorIndex(cursor) > cursorIndex(max)) return max;
  return cursor;
}

export function canShiftMonth(cursor, years, delta) {
  const next = shiftMonth(cursor, delta);
  const { min, max } = cursorBounds(years);
  return cursorIndex(next) >= cursorIndex(min) && cursorIndex(next) <= cursorIndex(max);
}

// Lands on a sensible month when the year changes from a picker rather than the
// arrows: the current month for this year, December for a past one. Landing on
// January of a past year would show the emptiest part of it.
export function cursorForYear(year) {
  return year === currentYear()
    ? { year, month: currentMonthUTC() }
    : { year, month: 12 };
}

// Weeks of a month as rows of `columns` cells, Monday first, null for a slot
// outside the month. With columns = 5 (Mon–Fri) weekend days have no slot and
// are not placed — see RealizedCalendar for why that's safe.
export function calendarWeeks({ year, month, columns = 5 }) {
  const total = daysInMonth(year, month);
  const firstCol = mondayIndex(new Date(Date.UTC(year, month - 1, 1)).getUTCDay());
  const rows = [];

  for (let day = 1; day <= total; day += 1) {
    const idx = firstCol + day - 1;
    const week = Math.floor(idx / 7);
    const col = idx % 7;
    while (rows.length <= week) rows.push(new Array(columns).fill(null));
    if (col < columns) rows[week][col] = { day, key: dayKey(year, month, day) };
  }

  // A month starting on a weekend produces a leading row with nothing in it
  // under a Mon–Fri grid; same for one ending on a weekend.
  return rows.filter((row) => row.some((cell) => cell !== null));
}

// Floats accumulated per day leave residue — a day whose sells net to zero can
// land on -2.8e-14, which would read as "−$0.00" in red. Classify and format the
// rounded value. Done here, not server-side: the rest of the payload stays exact.
export function toCents(val) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
