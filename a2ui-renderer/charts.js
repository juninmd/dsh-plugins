/**
 * Charts of the A2UI catalog: pure geometry plus the SVG that draws it.
 *
 * Inlined into `client.js` by `scripts/sync-shared.mjs`. Keep it free of
 * imports. Series colors are CSS variables, set for light and dark in `CHART_STYLES`.
 */

export const MAX_SERIES = 8;
export const MAX_POINTS = 200;
export const CHART_KINDS = ['bar', 'line', 'area', 'pie', 'donut'];
const PLOT = { top: 22, right: 12, bottom: 26, height: 230 };

/** Theme steps validated for contrast and color-vision deficiency on both harness surfaces. */
export const CHART_STYLES = `
.a2ui-chart { --a2ui-s1: #257de0; --a2ui-s2: #f47230; --a2ui-s3: #00b894; --a2ui-s4: #f2a600; --a2ui-s5: #ee7fac; --a2ui-s6: #008a17; --a2ui-s7: #6a4ce2; --a2ui-s8: #ec4647; position: relative; margin: 0; min-width: 0; }
[data-ds-dark-theme] .a2ui-chart { --a2ui-s1: #338ced; --a2ui-s2: #e76624; --a2ui-s3: #00a888; --a2ui-s4: #d28e05; --a2ui-s5: #e24d8b; --a2ui-s6: #0aac23; --a2ui-s7: #9887ef; --a2ui-s8: #eb6263; }
.a2ui-chartTitle { margin-bottom: 8px; font-size: 13px; line-height: 20px; font-weight: 500; }
.a2ui-plot { display: block; width: 100%; border-radius: 6px; }
.a2ui-plot:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.a2ui-plot text { fill: var(--dsw-alias-label-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
.a2ui-plot .a2ui-value { fill: var(--dsw-alias-label-primary); font-weight: 500; }
.a2ui-grid { stroke: var(--dsw-alias-border-l1); }
.a2ui-axis, .a2ui-cursor { stroke: var(--dsw-alias-border-l2); }
.a2ui-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 8px 0 0; padding: 0; list-style: none; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.a2ui-legend li { display: flex; align-items: center; gap: 6px; }
.a2ui-swatch { flex: none; width: 10px; height: 10px; border-radius: 3px; }
.a2ui-tip { position: absolute; z-index: 1; top: 0; max-width: 60%; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 4px 16px rgb(0 0 0 / 12%); font-size: 12px; line-height: 18px; pointer-events: none; }
.a2ui-tip strong { font-variant-numeric: tabular-nums; }
.a2ui-tipRow { display: flex; align-items: center; gap: 6px; }
.a2ui-chart details { margin-top: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.a2ui-chart summary { cursor: pointer; }
`;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const numberOf = (value) => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/**
 * Labels and series in one shape. Accepts `labels` with `series` (`{ name, values }`)
 * or `data`: a list of `{ label, value }`, which becomes one series.
 */
export function chartData({ labels, series, data }) {
  if (Array.isArray(data)) {
    const rows = data.filter(isRecord).slice(0, MAX_POINTS);
    return { labels: rows.map((row) => String(row.label ?? '')), series: [{ name: '', values: rows.map((row) => numberOf(row.value)) }] };
  }
  const list = (Array.isArray(series) ? series : []).filter((item) => isRecord(item) && Array.isArray(item.values)).slice(0, MAX_SERIES);
  const names = Array.isArray(labels) ? labels : [];
  const count = Math.min(MAX_POINTS, Math.max(names.length, ...list.map((item) => item.values.length), 0));
  return {
    labels: Array.from({ length: count }, (_unused, i) => String(names[i] ?? i + 1)),
    series: list.map((item, i) => ({ name: String(item.name ?? `${i + 1}`), values: Array.from({ length: count }, (_unused, at) => numberOf(item.values[at])) })),
  };
}

/** Round axis steps (1, 2, 5 × 10ⁿ) that cover the values and always include zero. */
export function niceTicks(low, high, wanted = 4) {
  const min = Math.min(0, low);
  const max = Math.max(0, high);
  const rough = (max - min || 1) / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((factor) => factor * power >= rough * 0.999) * power;
  const from = Math.floor(min / step);
  const to = Math.max(from + 1, Math.ceil(max / step));
  // Multiplying whole steps avoids the drift of adding 0.1 again and again.
  return Array.from({ length: to - from + 1 }, (_unused, i) => Number(((from + i) * step).toPrecision(12)));
}

/** Positive slices; from the eighth on they are added up in one, so no color repeats. */
export function pieSlices({ labels, series }, otherLabel) {
  const values = series[0]?.values ?? [];
  const parts = labels.map((label, i) => ({ label, value: values[i] ?? 0 })).filter(({ value }) => value > 0);
  const shown = parts.length > MAX_SERIES
    ? [...parts.slice(0, MAX_SERIES - 1), { label: otherLabel, value: parts.slice(MAX_SERIES - 1).reduce((sum, { value }) => sum + value, 0) }]
    : parts;
  const total = shown.reduce((sum, { value }) => sum + value, 0);
  let start = 0;
  return shown.map((part) => {
    const share = part.value / total;
    const slice = { ...part, share, start, end: start + share };
    start += share;
    return slice;
  });
}

function slicePath({ start, end }, radius, hole) {
  const at = (share, r) => `${(radius + r * Math.sin(share * 2 * Math.PI)).toFixed(2)} ${(radius - r * Math.cos(share * 2 * Math.PI)).toFixed(2)}`;
  // An arc cannot end where it starts, so a full circle stops just short.
  const stop = Math.min(end, start + 0.99999);
  const large = stop - start > 0.5 ? 1 : 0;
  const outer = `M ${at(start, radius)} A ${radius} ${radius} 0 ${large} 1 ${at(stop, radius)}`;
  return hole > 0 ? `${outer} L ${at(stop, hole)} A ${hole} ${hole} 0 ${large} 0 ${at(start, hole)} Z` : `${outer} L ${radius} ${radius} Z`;
}

/** A column with rounded corners on the end that carries the value only. */
function barPath(x, width, base, tip) {
  const r = Math.min(4, width / 2, Math.abs(base - tip));
  const side = tip < base ? r : -r;
  return `M ${x} ${base} V ${tip + side} Q ${x} ${tip} ${x + r} ${tip} H ${x + width - r} Q ${x + width} ${tip} ${x + width} ${tip + side} V ${base} Z`;
}

/** @param options.format - `(number) => text` in the user's language. */
export function createCharts({ React, format }) {
  const h = React.createElement;
  const { useEffect, useRef, useState } = React;
  const color = (index) => `var(--a2ui-s${index + 1})`;
  const cut = (text, chars) => (text.length > chars ? `${text.slice(0, Math.max(1, chars - 1))}…` : text);

  /** The width the chart really has, so its text never shrinks with it. */
  function useWidth() {
    const ref = useRef(null);
    const [width, setWidth] = useState(560);
    useEffect(() => {
      if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
      const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.round(entry.contentRect.width))));
      observer.observe(ref.current);
      return () => observer.disconnect();
    }, []);
    return [ref, width];
  }

  const Swatch = ({ index }) => h('span', { className: 'a2ui-swatch', 'aria-hidden': 'true', style: { background: color(index) } });

  function DataDetails({ data, unit, t }) {
    return h('details', null,
      h('summary', null, t('chartTable')),
      h('div', { className: 'a2ui-tableWrap' }, h('table', { className: 'a2ui-table' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), data.series.map((item, i) => h('th', { key: i, scope: 'col', 'data-number': true }, item.name || t('chartValue'))))),
        h('tbody', null, data.labels.map((label, at) => h('tr', { key: at },
          h('th', { scope: 'row' }, label),
          data.series.map((item, i) => h('td', { key: i, 'data-number': true }, item.values[at] === null ? '–' : format(item.values[at]) + unit))))))));
  }

  function Pie({ kind, data, title, unit, t }) {
    const [active, setActive] = useState(-1);
    const slices = pieSlices(data, t('chartOther'));
    const share = (slice) => `${Math.round(slice.share * 100)}%`;
    if (slices.length === 0) return h('p', { className: 'a2ui-hint' }, t('chartEmpty'));
    const focus = slices[active];
    return h('div', { className: 'a2ui-line' },
      h('svg', { className: 'a2ui-plot', style: { width: 180, flex: 'none' }, viewBox: '-2 -2 184 184', role: 'img', 'aria-label': [title, ...slices.map((slice) => `${slice.label} ${share(slice)}`)].filter(Boolean).join(', ') },
        slices.map((slice, i) => h('path', {
          key: i, d: slicePath(slice, 90, kind === 'donut' ? 54 : 0), fill: color(i), fillOpacity: active === -1 || active === i ? 1 : 0.45,
          stroke: 'var(--dsw-alias-bg-layer-1)', strokeWidth: slices.length > 1 ? 2 : 0,
          onPointerEnter: () => setActive(i), onPointerLeave: () => setActive(-1),
        })),
        kind === 'donut' && focus ? h('text', { className: 'a2ui-value', x: 90, y: 94, textAnchor: 'middle' }, share(focus)) : null),
      h('ul', { className: 'a2ui-legend', style: { flexDirection: 'column' } }, slices.map((slice, i) => h('li', { key: i },
        h(Swatch, { index: i }), `${slice.label}: `, h('strong', null, share(slice)), ` (${format(slice.value)}${unit})`))));
  }

  function Plot({ kind, data, title, unit, stacked, t }) {
    const [box, width] = useWidth();
    const [active, setActive] = useState(-1);
    const { labels, series } = data;
    const isBar = kind === 'bar';
    const isStacked = isBar && stacked;
    const sums = (sign) => labels.map((_label, at) => series.reduce((sum, { values }) => sum + (values[at] * sign > 0 ? values[at] : 0), 0));
    const extremes = isStacked ? [...sums(1), ...sums(-1)] : series.flatMap(({ values }) => values.filter((value) => value !== null));
    if (extremes.length === 0) return h('p', { className: 'a2ui-hint' }, t('chartEmpty'));

    const ticks = niceTicks(Math.min(...extremes), Math.max(...extremes));
    const [bottom, top] = [ticks[0], ticks[ticks.length - 1]];
    const left = 14 + Math.max(...ticks.map((tick) => format(tick).length)) * 6.5;
    const plotWidth = width - left - PLOT.right;
    const plotHeight = PLOT.height - PLOT.top - PLOT.bottom;
    const band = plotWidth / labels.length;
    const x = (at) => left + band * (at + 0.5);
    const y = (value) => PLOT.top + plotHeight * (1 - (value - bottom) / (top - bottom));
    // Labels thin out before they collide: each one gets room for at least six characters.
    const every = Math.ceil(42 / band);
    const lastAt = labels.length - 1;

    function bars() {
      const inBand = isStacked ? 1 : series.length;
      const thick = Math.max(1, Math.min(24, (band * 0.7) / inBand - 2));
      const showValues = !isStacked && inBand * labels.length <= 8;
      return labels.flatMap((_label, at) => {
        const base = { up: 0, down: 0 };
        return series.map(({ values }, i) => {
          const value = values[at];
          if (value === null || value === 0) return null;
          const side = value > 0 ? 'up' : 'down';
          const from = isStacked ? base[side] : 0;
          base[side] = from + value;
          const at0 = x(at) - ((thick + 2) * inBand - 2) / 2 + (isStacked ? 0 : i * (thick + 2));
          const tip = y(from + value);
          // The gap between stacked parts comes off the lower one.
          const start = y(from) + (from === 0 ? 0 : side === 'up' ? -2 : 2);
          return h('g', { key: `${at}-${i}` },
            h('path', { d: barPath(at0, thick, start, tip), fill: color(i), fillOpacity: active === -1 || active === at ? 1 : 0.55 }),
            showValues ? h('text', { className: 'a2ui-value', x: at0 + thick / 2, y: value > 0 ? tip - 5 : tip + 13, textAnchor: 'middle' }, format(value)) : null);
        });
      });
    }

    /** Between two gaps a line has no length, so only a dot shows the value. */
    const isAlone = (values, at) => (values[at - 1] ?? null) === null && (values[at + 1] ?? null) === null;

    function lines() {
      return series.map(({ values }, i) => {
        const runs = [];
        values.forEach((value, at) => {
          if (value === null) return;
          if (at === 0 || values[at - 1] === null) runs.push([]);
          runs[runs.length - 1].push([x(at), y(value)]);
        });
        const points = (run) => run.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
        return h('g', { key: i },
          kind === 'area' ? runs.map((run, r) => h('polygon', { key: `a${r}`, points: `${run[0][0]},${y(0)} ${points(run)} ${run[run.length - 1][0]},${y(0)}`, fill: color(i), fillOpacity: 0.1 })) : null,
          runs.map((run, r) => h('polyline', { key: r, points: points(run), fill: 'none', stroke: color(i), strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' })),
          values.map((value, at) => (value !== null && (at === active || at === lastAt || isAlone(values, at))
            ? h('circle', { key: at, cx: x(at), cy: y(value), r: 4, fill: color(i), stroke: 'var(--dsw-alias-bg-layer-1)', strokeWidth: 2 }) : null)));
      });
    }

    const move = (event) => {
      const { left: from } = event.currentTarget.getBoundingClientRect();
      setActive(Math.max(0, Math.min(lastAt, Math.floor((event.clientX - from - left) / band))));
    };
    const onKeyDown = (event) => {
      const next = { ArrowRight: Math.min(lastAt, active + 1), ArrowLeft: Math.max(0, active - 1), Home: 0, End: lastAt, Escape: -1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      setActive(next);
    };
    const isRight = active >= labels.length / 2;
    return h('div', { ref: box, style: { position: 'relative' } },
      h('svg', {
        className: 'a2ui-plot', viewBox: `0 0 ${width} ${PLOT.height}`, height: PLOT.height, tabIndex: 0, role: 'img',
        'aria-label': t('chartLabel', { title: title || t('chart'), n: labels.length }),
        onPointerMove: move, onPointerLeave: () => setActive(-1), onBlur: () => setActive(-1), onKeyDown,
      },
      ticks.map((tick) => h('g', { key: tick },
        h('line', { className: tick === 0 ? 'a2ui-axis' : 'a2ui-grid', x1: left, x2: width - PLOT.right, y1: y(tick), y2: y(tick) }),
        h('text', { x: left - 8, y: y(tick) + 4, textAnchor: 'end' }, format(tick)))),
      labels.map((label, at) => (at % every === 0 ? h('text', { key: at, x: x(at), y: PLOT.height - 8, textAnchor: 'middle' }, cut(label, Math.floor((band * every) / 7))) : null)),
      active >= 0 && !isBar ? h('line', { className: 'a2ui-cursor', x1: x(active), x2: x(active), y1: PLOT.top, y2: PLOT.height - PLOT.bottom }) : null,
      isBar ? bars() : lines()),
      active >= 0
        ? h('div', { className: 'a2ui-tip', role: 'status', style: isRight ? { right: width - x(active) + 12 } : { left: x(active) + 12 } },
          h('div', null, labels[active]),
          series.map((item, i) => h('div', { key: i, className: 'a2ui-tipRow' },
            h(Swatch, { index: i }), h('strong', null, item.values[active] === null ? '–' : format(item.values[active]) + unit), item.name)))
        : null);
  }

  /** `t` needs the texts `chart`, `chartLabel`, `chartEmpty`, `chartOther`, `chartTable`, and `chartValue`. */
  function Chart({ kind, title, unit = '', stacked = false, t, ...source }) {
    const data = chartData(source);
    const isPie = kind === 'pie' || kind === 'donut';
    const suffix = unit === '' || unit === '%' ? unit : ` ${unit}`;
    return h('figure', { className: 'a2ui-chart' },
      title ? h('figcaption', { className: 'a2ui-chartTitle' }, title) : null,
      h(isPie ? Pie : Plot, { kind: CHART_KINDS.includes(kind) ? kind : 'bar', data, title, unit: suffix, stacked, t }),
      !isPie && data.series.length > 1
        ? h('ul', { className: 'a2ui-legend' }, data.series.map((item, i) => h('li', { key: i }, h(Swatch, { index: i }), item.name))) : null,
      h(DataDetails, { data, unit: suffix, t }));
  }

  return { Chart };
}
