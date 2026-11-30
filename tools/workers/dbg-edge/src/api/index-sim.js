/**
 * Simulated DAX feed for the demo (snapshot, intraday series, constituents), marked mock in every
 * answer. The previous close is real (published by Eurex with the DAX futures statistics); the
 * moves during the day are a deterministic random walk per trading day, so every visitor sees
 * the same values at the same minute. Xetra trading: 09:00-17:30 Frankfurt time, weekdays
 * except Xetra holidays.
 */
/* eslint-disable no-bitwise -- FNV-1a hash and mulberry32 PRNG need bitwise operations */
import { ApiError, upstream } from './http.js';
import { berlinToIso } from './eurex.js';
import SEED from './dax-seed.js';

export const DAX = 'DE0008469008';
const OPEN = 9 * 60;
const LENGTH = 510;
// Xetra trading calendar: weekdays without trading (extend once a year)
const HOLIDAYS = new Set([
  '2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-12-24', '2026-12-25', '2026-12-31',
  '2027-01-01', '2027-03-26', '2027-03-29', '2027-12-24', '2027-12-31',
]);

function berlin(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

const previousDay = (date) => new Date(new Date(`${date}T12:00:00Z`).getTime() - 86400000);

/** The trading session shown at `now`: date, open (ISO UTC) and minutes traded so far. */
export function session(now = new Date()) {
  let p = berlin(now);
  let minutes = p.minutes - OPEN;
  while (['Sat', 'Sun'].includes(p.weekday) || HOLIDAYS.has(p.date) || minutes < 0) {
    p = berlin(previousDay(p.date));
    minutes = LENGTH;
  }
  return { date: p.date, open: berlinToIso(`${p.date}T09:00:00`), minutes: Math.min(minutes, LENGTH) };
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Log return from the previous close for each minute 0..minutes of a day (deterministic). */
export function walk(date, isin, minutes, sigma = 0.0006) {
  const next = random(hash(`${date}|${isin}`));
  const out = [0];
  let x = 0;
  for (let i = 1; i <= minutes; i += 1) {
    const gauss = Math.sqrt(-2 * Math.log(next() || 1e-12)) * Math.cos(2 * Math.PI * next());
    x = Math.max(-0.035, Math.min(0.035, x + sigma * gauss - 0.002 * x));
    out.push(x);
  }
  return out;
}

const round2 = (n) => Math.round(n * 100) / 100;

async function prevClose() {
  const stats = await upstream('https://www.eurex.com/api/v1/overallstatistics/34642?filtertype=overview', 600, { accept: 'application/json', as: 'json' });
  const close = stats?.header?.underlyingClosingPrice;
  if (!close) throw new ApiError(502, 'upstream', 'no previous DAX close from Eurex');
  return round2(close);
}

const meta = (asOf) => ({
  source: 'Simulated index feed for the demo (previous close: Eurex)', asOf, delayMinutes: 0, mock: true,
});

function day(isin) {
  if (isin !== DAX) throw new ApiError(404, 'unknown-index', `only the DAX (${DAX}) is simulated`);
  const s = session();
  const time = new Date(new Date(s.open).getTime() + s.minutes * 60000).toISOString();
  return { s, time, w: walk(s.date, isin, s.minutes) };
}

/** Minutes 0, r, 2r … of the session so far, plus the current minute. */
function steps(minutes, resolution) {
  const out = [];
  for (let i = 0; i <= minutes; i += resolution) out.push(i);
  if (out[out.length - 1] !== minutes) out.push(minutes);
  return out;
}

/** GET /api/market/index/{isin} */
export async function snapshot(isin) {
  const { s, time, w } = day(isin);
  const base = await prevClose();
  // high and low over the 5-minute points the chart draws, so both always agree
  const levels = steps(s.minutes, 5).map((i) => round2(base * Math.exp(w[i])));
  const last = levels[levels.length - 1];
  return {
    body: {
      isin,
      name: 'DAX',
      last,
      change: round2(last - base),
      changePercent: round2(((last - base) / base) * 100),
      dayHigh: Math.max(...levels),
      dayLow: Math.min(...levels),
      prevClose: base,
      currency: 'PTS',
      time,
    },
    meta: meta(time),
    maxAge: 15,
  };
}

/** GET /api/market/index/{isin}/intraday?resolution=1|5|15 */
export async function intraday(isin, url) {
  const resolution = Number(url.searchParams.get('resolution') || 5);
  if (![1, 5, 15].includes(resolution)) throw new ApiError(400, 'bad-resolution', 'resolution must be 1, 5 or 15');
  const { s, time, w } = day(isin);
  const base = await prevClose();
  const open = new Date(s.open).getTime();
  return {
    body: {
      isin,
      resolution,
      prevClose: base,
      points: steps(s.minutes, resolution).map((i) => ({
        t: new Date(open + i * 60000).toISOString(),
        v: round2(base * Math.exp(w[i])),
      })),
    },
    meta: meta(time),
    maxAge: 30,
  };
}

const SORTS = {
  turnover: (a, b) => a.turnover - b.turnover,
  change: (a, b) => a.changePercent - b.changePercent,
  name: (a, b) => a.name.localeCompare(b.name),
};

/** GET /api/market/index/{isin}/constituents?sort=turnover|change|name&order=desc|asc */
export async function constituents(isin, url) {
  const { s, time, w } = day(isin);
  const sort = SORTS[url.searchParams.get('sort')] || SORTS.turnover;
  const fallback = url.searchParams.get('sort') === 'name' ? 'asc' : 'desc';
  const desc = (url.searchParams.get('order') || fallback) === 'desc';
  const share = s.minutes / LENGTH;
  const items = SEED.map((stock) => {
    const beta = 0.7 + (hash(stock.isin) % 60) / 100;
    const own = walk(s.date, stock.isin, s.minutes, 0.0009);
    const ret = beta * w[s.minutes] + own[s.minutes];
    const last = round2(stock.ref * Math.exp(ret));
    const volume = Math.round(stock.volume * share * (0.6 + (hash(`${s.date}${stock.isin}`) % 80) / 100));
    return {
      isin: stock.isin,
      wkn: stock.wkn,
      name: stock.name,
      last,
      change: round2(last - stock.ref),
      changePercent: round2((Math.exp(ret) - 1) * 100),
      volume,
      turnover: round2(volume * last),
      time,
    };
  }).sort((a, b) => (desc ? -sort(a, b) : sort(a, b)));
  return { body: { isin, items }, meta: meta(time), maxAge: 30 };
}
