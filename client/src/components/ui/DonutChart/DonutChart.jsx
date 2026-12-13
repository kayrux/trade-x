import { useState } from 'react';
import './DonutChart.css';

// Inline SVG, so unlike the canvas charts (CandleChart, ValueChart) the slices
// can wear the --color-chart-* custom properties directly and follow the theme
// for free. Those two hardcode hexes because a canvas can't read CSS variables;
// that isn't a house style to copy here.
//
// One stroked <circle> per slice on a shared radius rather than <path> arcs: a
// 360-degree arc degenerates to a point and renders nothing, so a single-slice
// ring would need a special case, and a sub-1% arc is a mitered sliver where a
// butt-capped stroke stays a clean band. No trigonometry either, so no
// accumulated error at the seams.
const R = 40;
const CIRC = 2 * Math.PI * R;
const WIDTH = 14;
const WIDTH_ACTIVE = 17;

// A slice smaller than a tenth of a percent still draws an arc, so showing it
// as "0.0%" next to a visible band reads as a bug.
function formatPct(pct) {
  return pct === 0 ? '<0.1%' : `${pct.toFixed(1)}%`;
}

function sliceColor(slice) {
  return slice.colorIndex == null
    ? 'var(--color-chart-other)'
    : `var(--color-chart-${slice.colorIndex})`;
}

// Percentages arrive pre-rounded from the caller so the ring and the legend
// can't disagree. The arc lengths are still derived from pct, with the last
// slice taking the remainder so the ring closes exactly.
function arcs(slices) {
  let used = 0;
  return slices.map((slice, i) => {
    const length = i === slices.length - 1 ? CIRC - used : (slice.pct / 100) * CIRC;
    const arc = { slice, length, offset: used };
    used += length;
    return arc;
  });
}

function DonutChart({
  slices = [],
  centerValue,
  centerCaption,
  formatValue = (n) => String(n),
  onSelect,
  loading,
  emptyLabel = 'Nothing to show',
  size = 220,
}) {
  const [activeKey, setActiveKey] = useState(null);
  const active = slices.find((s) => s.key === activeKey) ?? null;
  const isEmpty = !slices.length;

  return (
    <div className="donut">
      <div className="donut__figure" style={{ width: size, height: size }}>
        <svg
          viewBox="0 0 100 100"
          className={`donut__svg${loading ? ' donut__svg--loading' : ''}`}
          role="img"
          aria-label={centerCaption || 'Allocation'}
        >
          {/* Also the empty and loading state, and it hides any seam. */}
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke="var(--color-border)"
            strokeWidth={WIDTH}
          />
          {/* Starts the ring at 12 o'clock and runs clockwise. */}
          <g transform="rotate(-90 50 50)">
            {!loading &&
              arcs(slices).map(({ slice, length, offset }) => (
                <circle
                  key={slice.key}
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke={sliceColor(slice)}
                  // Radius never changes with state — the shared radius is what
                  // keeps the seam arithmetic exact.
                  strokeWidth={active?.key === slice.key ? WIDTH_ACTIVE : WIDTH}
                  strokeLinecap="butt"
                  strokeDasharray={`${length} ${CIRC - length}`}
                  strokeDashoffset={-offset}
                  className={`donut__arc${
                    active && active.key !== slice.key ? ' donut__arc--dim' : ''
                  }`}
                  onMouseEnter={() => setActiveKey(slice.key)}
                  onMouseLeave={() => setActiveKey(null)}
                  aria-hidden="true"
                />
              ))}
          </g>
        </svg>
        <div className="donut__center">
          {loading ? (
            <span className="donut__center-caption">Loading…</span>
          ) : active ? (
            <>
              <span className="donut__center-value">{formatValue(active.value)}</span>
              <span className="donut__center-caption">
                {active.label} · {formatPct(active.pct)}
              </span>
            </>
          ) : (
            <>
              <span className="donut__center-value">{centerValue}</span>
              <span className="donut__center-caption">
                {isEmpty ? emptyLabel : centerCaption}
              </span>
            </>
          )}
        </div>
      </div>

      {/* The legend is the accessible form of the chart: every row carries its
          label and percentage as text, so colour is never the only channel.
          Focusing a row lights its arc, which is why it lives in here rather
          than being assembled by each page. */}
      {loading ? (
        <ul className="donut__legend" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="donut__item">
              <span className="donut__skel" />
            </li>
          ))}
        </ul>
      ) : isEmpty ? null : (
        <ul className="donut__legend">
          {slices.map((slice) => {
            const clickable = typeof onSelect === 'function' && slice.key !== '__other';
            const body = (
              <>
                <span
                  className="donut__swatch"
                  style={{ background: sliceColor(slice) }}
                  aria-hidden="true"
                />
                <span className="donut__label">{slice.label}</span>
                <span className="donut__pct">{formatPct(slice.pct)}</span>
                <span className="donut__value">{formatValue(slice.value)}</span>
              </>
            );
            const rowClass = `donut__row${
              active?.key === slice.key ? ' donut__row--active' : ''
            }${clickable ? ' donut__row--clickable' : ''}`;
            const hover = {
              onMouseEnter: () => setActiveKey(slice.key),
              onMouseLeave: () => setActiveKey(null),
            };
            return (
              <li key={slice.key} className="donut__item">
                {clickable ? (
                  <button
                    type="button"
                    className={rowClass}
                    onClick={() => onSelect(slice.key)}
                    onFocus={() => setActiveKey(slice.key)}
                    onBlur={() => setActiveKey(null)}
                    {...hover}
                  >
                    {body}
                  </button>
                ) : (
                  <div className={rowClass} {...hover}>
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default DonutChart;
