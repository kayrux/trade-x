import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ResolutionSwitcher from '../../components/ui/ResolutionSwitcher/ResolutionSwitcher';
import {
  MONTH_NAMES,
  MONTH_SHORT,
  WEEKDAY_SHORT,
  calendarWeeks,
  canShiftMonth,
  changeClass,
  currentMonthUTC,
  currentYear,
  cursorForYear,
  formatSignedMoney,
  isWeekendKey,
  monthLabel,
  shiftMonth,
  todayKeyUTC,
  toCents,
} from './portfolioFormat';
import './RealizedCalendar.css';

// Realized profit and loss as a calendar. Page-local beside the Portfolio page
// for the same reason as RealizedGainsTable: it reads portfolioFormat directly.
//
// Dumb by design — no fetching and no internal cursor. The parent owns the
// cursor because the parent's request is keyed on its year, which is what makes
// crossing a year boundary exactly one refetch.

export const VIEWS = ['Month', 'Year', 'All time'];

// Markets are shut at the weekend, so a Mon–Fri grid normally hides nothing. But
// trades are hand-entered and a date isn't validated against a market calendar,
// so widen to all seven columns for any year that actually has a weekend-dated
// sale. Decided per year rather than per month so the grid doesn't change width
// while arrowing through one.
//
// Either way the headline total is read from the server's own figure, never
// summed from rendered cells, so a dropped cell could never make the page
// disagree with itself.
function columnsFor(byDay) {
  return byDay && byDay.some((d) => isWeekendKey(d.date)) ? 7 : 5;
}

function cellClass(entry, extra) {
  if (!entry) return `realized-calendar__cell realized-calendar__cell--empty ${extra}`;
  return `realized-calendar__cell realized-calendar__cell--${changeClass(
    toCents(entry.realized),
  )} ${extra}`;
}

function amountLabel(entry) {
  if (!entry) return 'no sales';
  const value = formatSignedMoney(toCents(entry.realized));
  return `${value}, ${entry.sells} sell${entry.sells === 1 ? '' : 's'}`;
}

function DayCell({ cell, entry, isToday, secret }) {
  if (!cell) return <div className="realized-calendar__cell realized-calendar__cell--outside" />;

  const month = MONTH_NAMES[Number(cell.key.slice(5, 7)) - 1];
  const year = cell.key.slice(0, 4);

  return (
    <div
      className={cellClass(entry, `realized-calendar__day${isToday ? ' realized-calendar__day--today' : ''}`)}
      aria-label={`${month} ${cell.day}, ${year} — ${amountLabel(entry)}${isToday ? ' (today)' : ''}`}
    >
      <span className="realized-calendar__day-head">
        <span className="realized-calendar__day-num">{cell.day}</span>
        {isToday && <span className="realized-calendar__today">Today</span>}
      </span>
      {entry ? (
        <span className="realized-calendar__figure">
          {secret(formatSignedMoney(toCents(entry.realized)))}
        </span>
      ) : (
        <span className="realized-calendar__figure realized-calendar__figure--none">—</span>
      )}
    </div>
  );
}

function TileGrid({ tiles, secret, onSelect }) {
  return (
    <div className="realized-calendar__tiles">
      {tiles.map((t) => (
        <button
          key={t.key}
          type="button"
          className={cellClass(t.entry, 'realized-calendar__month')}
          onClick={() => onSelect(t)}
          disabled={t.disabled}
          aria-label={`${t.label} — ${t.disabled ? 'not reached yet' : amountLabel(t.entry)}`}
        >
          <span className="realized-calendar__tile-label">{t.label}</span>
          <span
            className={`realized-calendar__figure${
              t.entry ? '' : ' realized-calendar__figure--none'
            }`}
          >
            {t.entry ? secret(formatSignedMoney(toCents(t.entry.realized))) : '—'}
          </span>
        </button>
      ))}
    </div>
  );
}

function RealizedCalendar({
  view = 'Month',
  cursor,
  onCursorChange,
  onViewChange,
  byDay,
  byMonth,
  byYear,
  years,
  loading,
  secret = (node) => node,
}) {
  // Keyed on the raw props: a `?? []` fallback would be a new array every render
  // and defeat the memo.
  const dayMap = useMemo(
    () => new Map((byDay ?? []).map((d) => [d.date, d])),
    [byDay],
  );
  const monthMap = useMemo(
    () => new Map((byMonth ?? []).map((m) => [m.month, m])),
    [byMonth],
  );
  const columns = useMemo(() => columnsFor(byDay), [byDay]);
  const weeks = useMemo(
    () => calendarWeeks({ year: cursor.year, month: cursor.month, columns }),
    [cursor.year, cursor.month, columns],
  );

  const today = todayKeyUTC();
  const isAllTime = view === 'All time';
  const isYear = view === 'Year';

  const label = isAllTime ? 'All time' : isYear ? String(cursor.year) : monthLabel(cursor);
  const step = isYear ? 12 : 1;
  const canBack = canShiftMonth(cursor, years, -step);
  const canForward = canShiftMonth(cursor, years, step);

  return (
    <div className="realized-calendar">
      <div className="realized-calendar__bar">
        {/* All time has nothing to page through, so the arrows are omitted
            rather than rendered permanently dead. */}
        {isAllTime ? (
          <span className="realized-calendar__label realized-calendar__label--solo">{label}</span>
        ) : (
          <div className="realized-calendar__nav">
            <button
              type="button"
              className="realized-calendar__arrow"
              onClick={() => onCursorChange(shiftMonth(cursor, -step))}
              disabled={!canBack}
              aria-label={isYear ? 'Previous year' : 'Previous month'}
            >
              <ChevronLeft size={18} />
            </button>
            <span className="realized-calendar__label">{label}</span>
            <button
              type="button"
              className="realized-calendar__arrow"
              onClick={() => onCursorChange(shiftMonth(cursor, step))}
              disabled={!canForward}
              aria-label={isYear ? 'Next year' : 'Next month'}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
        {onViewChange && (
          <ResolutionSwitcher resolution={view} onChange={onViewChange} options={VIEWS} />
        )}
      </div>

      {isAllTime ? (
        (byYear ?? []).length === 0 ? (
          <p className="realized-calendar__empty">No realized gains yet.</p>
        ) : (
          <TileGrid
            tiles={byYear.map((y) => ({ key: y.year, label: String(y.year), entry: y }))}
            secret={secret}
            // cursorForYear rather than a bare month: landing on a month past
            // the current one would put the cursor outside its own bounds and
            // disable both arrows.
            onSelect={(t) => {
              onCursorChange(cursorForYear(t.key));
              if (onViewChange) onViewChange('Year');
            }}
          />
        )
      ) : isYear ? (
        <TileGrid
          tiles={MONTH_SHORT.map((name, i) => ({
            key: i + 1,
            label: name,
            entry: monthMap.get(i + 1) ?? null,
            // A month that hasn't happened yet can't hold realized gains, and
            // navigating into one would strand the cursor past its max bound.
            disabled: cursor.year === currentYear() && i + 1 > currentMonthUTC(),
          }))}
          secret={secret}
          onSelect={(t) => {
            onCursorChange({ year: cursor.year, month: t.key });
            if (onViewChange) onViewChange('Month');
          }}
        />
      ) : (
        <div className={`realized-calendar__grid realized-calendar__grid--cols-${columns}`}>
          {WEEKDAY_SHORT.slice(0, columns).map((d) => (
            <span key={d} className="realized-calendar__weekday">{d}</span>
          ))}
          {weeks.map((row, w) =>
            row.map((cell, c) => (
              <DayCell
                key={cell ? cell.key : `blank-${w}-${c}`}
                cell={cell}
                entry={cell ? dayMap.get(cell.key) ?? null : null}
                isToday={!!cell && cell.key === today}
                secret={secret}
              />
            )),
          )}
        </div>
      )}

      {!loading && !isAllTime && !isYear && dayMap.size === 0 && (
        <p className="realized-calendar__empty">No sales in {monthLabel(cursor)}.</p>
      )}
    </div>
  );
}

export default RealizedCalendar;
