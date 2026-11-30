/**
 * Pure geometry of the price-chart block: scales, ticks, the SVG path, the nearest point to the
 * pointer and the numbers of the text alternative. No DOM, so it runs under node --test.
 */

const round1 = (n) => Math.round(n * 10) / 10;
const isNumber = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const HOUR = 3600000;

/** Round tick values (steps of 1, 2, 2.5 or 5 × 10^n) that cover min..max in about count steps. */
export function niceTicks(min, max, count = 4) {
  let lo = Math.min(min, max);
  let hi = Math.max(min, max);
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.01 || 1;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = magnitude * ([1, 2, 2.5, 5, 10].find((n) => n * magnitude >= raw - 1e-12) || 10);
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  const fix = (n) => Number(n.toFixed(decimals));
  const ticks = [];
  const end = Math.ceil(hi / step) * step + step / 1e6;
  for (let v = Math.floor(lo / step) * step; v <= end; v += step) {
    ticks.push(fix(v));
  }
  return ticks;
}

/**
 * The series in a box { width, height, top, right, bottom, left, sessionMinutes = 510 }:
 * coords [{ x, y, t, v }], the line path, the y of the previous close, y ticks and the time
 * domain (at least one session from the first point, so the line grows during the day).
 */
export function chartGeometry(points, prevClose, box) {
  const {
    width, height, top, right, bottom, left, sessionMinutes = 510,
  } = box;
  const series = (points || []).filter((p) => p && Number.isFinite(Number(p.v)) && p.t);
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const hasPrev = isNumber(prevClose);
  if (!series.length) {
    return {
      coords: [], path: '', prevY: null, yTicks: [], xFrom: null, xTo: null,
    };
  }

  const values = series.map((p) => Number(p.v)).concat(hasPrev ? [Number(prevClose)] : []);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 4);
  const yMin = ticks[0];
  const yMax = ticks.at(-1);
  const y = (v) => round1(top + plotH - ((v - yMin) / (yMax - yMin)) * plotH);

  const xFrom = Date.parse(series[0].t);
  const xTo = Math.max(Date.parse(series.at(-1).t), xFrom + sessionMinutes * 60000);
  const x = (ms) => round1(left + ((ms - xFrom) / (xTo - xFrom || 1)) * plotW);

  const coords = series.map((p) => ({
    x: x(Date.parse(p.t)), y: y(Number(p.v)), t: p.t, v: Number(p.v),
  }));
  const path = coords.map((c, i) => `${i ? 'L' : 'M'}${c.x},${c.y}`).join(' ');
  return {
    coords,
    path,
    prevY: hasPrev ? y(Number(prevClose)) : null,
    yTicks: ticks.map((value) => ({ value, y: y(value) })),
    xFrom,
    xTo,
    x,
  };
}

/** Index of the point whose x is closest to the given x (coords sorted by x); -1 when empty. */
export function nearestIndex(coords, x) {
  if (!coords.length) return -1;
  let lo = 0;
  let hi = coords.length - 1;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (coords[mid].x <= x) lo = mid;
    else hi = mid;
  }
  return Math.abs(coords[hi].x - x) < Math.abs(coords[lo].x - x) ? hi : lo;
}

/** Full (UTC) hours from..to, every n hours; whole-hour time zones show them as full hours. */
export function hourTicks(from, to, every = 1) {
  const ticks = [];
  const stepMs = every * HOUR;
  for (let ms = Math.ceil(from / stepMs) * stepMs; ms <= to; ms += stepMs) ticks.push(ms);
  return ticks;
}

/** Open, high, low, last and change against the previous close; null without points. */
export function summarize(points, prevClose) {
  const series = (points || []).filter((p) => p && Number.isFinite(Number(p.v)));
  if (!series.length) return null;
  const values = series.map((p) => Number(p.v));
  const last = values.at(-1);
  const hasPrev = isNumber(prevClose) && Number(prevClose) !== 0;
  return {
    from: series[0].t,
    to: series.at(-1).t,
    open: values[0],
    high: Math.max(...values),
    low: Math.min(...values),
    last,
    changePercent: hasPrev ? Math.round(((last - prevClose) / prevClose) * 10000) / 100 : null,
  };
}
