/**
 * Pure helpers of the demo readiness check (tools/smoke/demo-check.mjs), order 35.
 * Unit tests: test/smoke-checks.test.mjs.
 */

/* ---------- Eurex quotes against trading hours ---------- */

const TZ = 'Europe/Berlin';
// FDAX, FESX and FGBL trade Monday to Friday 01:10-22:00 Frankfurt time, except on Eurex holidays
const OPEN = 1 * 60 + 10;
const CLOSE = 22 * 60;
const HOLIDAYS = new Set([
  '2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-12-24', '2026-12-25', '2026-12-31',
  '2027-01-01', '2027-03-26', '2027-03-29', '2027-12-24', '2027-12-31',
]);
const DAYS = {
  Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0,
};

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
});

/** Frankfurt calendar parts of a time */
function local(ms) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map(({ type, value }) => [type, value]));
  return {
    y: Number(p.year), m: Number(p.month), d: Number(p.day), minutes: Number(p.hour) * 60 + Number(p.minute),
    weekday: DAYS[p.weekday], date: `${p.year}-${p.month}-${p.day}`,
  };
}

/** UTC milliseconds of a Frankfurt wall-clock time */
function utcOf(y, m, d, minutes) {
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  let guess = wall;
  for (let i = 0; i < 2; i += 1) {
    const l = local(guess);
    const shown = Date.UTC(l.y, l.m - 1, l.d, 0, l.minutes);
    guess += wall - shown;
  }
  return guess;
}

const tradingDay = (l) => l.weekday >= 1 && l.weekday <= 5 && !HOLIDAYS.has(l.date);

/** the end of the last trading session before `ms` (when the market is closed) */
function lastClose(ms) {
  let probe = ms;
  for (let i = 0; i < 12; i += 1) {
    const l = local(probe);
    if (tradingDay(l) && (i > 0 || l.minutes >= CLOSE)) return utcOf(l.y, l.m, l.d, CLOSE);
    probe = utcOf(l.y, l.m, l.d, 12 * 60) - 24 * 3600000; // noon of the day before
  }
  return null;
}

/**
 * Is a delayed Eurex quote as fresh as it can be? { status, open, ageMinutes, lastClose }
 * - fresh: the market is open and the quote is at most delay + grace minutes old
 * - closed: the market is closed (or just opened) and the quote is from the end of the last session
 * - stale: older than that; missing: no valid time
 */
export function quoteFreshness(asOf, now = new Date(), { delayMinutes = 15, graceMinutes = 20 } = {}) {
  const t = asOf ? Date.parse(asOf) : NaN;
  const nowMs = now.getTime();
  const l = local(nowMs);
  const open = tradingDay(l) && l.minutes >= OPEN && l.minutes < CLOSE;
  if (Number.isNaN(t)) return { status: 'missing', open };
  const limit = delayMinutes + graceMinutes;
  const ageMinutes = Math.round((nowMs - t) / 60000);
  if (open && ageMinutes <= limit) return { status: 'fresh', open, ageMinutes };
  // closed, or open for less than the delay: the last quote of the session before is expected
  const justOpened = open && l.minutes - OPEN <= limit;
  const close = open ? lastClose(utcOf(l.y, l.m, l.d, 0)) : lastClose(nowMs);
  if ((!open || justOpened) && close && t >= close - limit * 60000) {
    return {
      status: 'closed', open, ageMinutes, lastClose: new Date(close).toISOString(),
    };
  }
  return {
    status: 'stale', open, ageMinutes, ...(close ? { lastClose: new Date(close).toISOString() } : {}),
  };
}

/* ---------- RSS 2.0 ---------- */

const ENTITY = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i;
const ATTRS = /^(?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*$/;
const RFC822 = /^(?:[A-Z][a-z]{2}, )?\d{1,2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}(?::\d{2})? (?:[A-Z]{1,4}|[+-]\d{4})$/;

/** a small well-formedness parse: { root, problems } with elements { name, attrs, children, text } */
function parseXml(source) {
  const problems = [];
  const text = source
    .replace(/^﻿/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (m, inner) => inner.replace(/[<&]/g, ' ').replace(/^$/, ' '));
  const doc = { name: '#doc', children: [], text: '' };
  const stack = [doc];
  const tag = /<(\/?)([A-Za-z_][\w.:-]*)([^<>]*?)(\/?)>/g;
  let last = 0;
  const addText = (chunk) => {
    if (!chunk) return;
    if (chunk.includes('<') || chunk.includes('>')) problems.push('a stray < or > outside a tag');
    if (ENTITY.test(chunk)) problems.push('an & that is not an entity');
    stack.at(-1).text += chunk;
  };
  let m = tag.exec(text);
  while (m) {
    addText(text.slice(last, m.index));
    last = tag.lastIndex;
    const [, close, name, attrs, self] = m;
    if (close) {
      const open = stack.pop();
      if (!open || open.name !== name) {
        problems.push(`</${name}> closes <${open?.name}>`);
        return { root: null, problems };
      }
    } else {
      if (!ATTRS.test(attrs)) problems.push(`bad attributes on <${name}>`);
      const el = {
        name, attrs, children: [], text: '',
      };
      stack.at(-1).children.push(el);
      if (!self) stack.push(el);
    }
    m = tag.exec(text);
  }
  addText(text.slice(last));
  if (stack.length > 1) problems.push(`<${stack.at(-1).name}> is not closed`);
  const elements = doc.children;
  if (elements.length !== 1) problems.push(`${elements.length} root elements`);
  if (doc.text.trim()) problems.push('text outside the root element');
  return { root: elements[0] || null, problems };
}

const child = (el, name) => el?.children.find((c) => c.name === name);
const textOf = (el) => (el ? `${el.text}${el.children.map(textOf).join('')}`.trim() : '');

/** Valid RSS 2.0 with items? { ok, items, problems } */
export function rssCheck(xml) {
  if (!String(xml || '').trim()) return { ok: false, items: 0, problems: ['empty answer'] };
  const { root, problems } = parseXml(String(xml));
  if (!root) return { ok: false, items: 0, problems };
  if (root.name !== 'rss') problems.push(`the root is <${root.name}>, not <rss>`);
  else if (!/\bversion\s*=\s*["']2\.0["']/.test(root.attrs)) problems.push('rss version is not 2.0');
  const channel = child(root, 'channel');
  if (!channel) return { ok: false, items: 0, problems: [...problems, 'no <channel>'] };
  if (!textOf(child(channel, 'title'))) problems.push('the channel has no title');
  if (!textOf(child(channel, 'link'))) problems.push('the channel has no link');
  const items = channel.children.filter((c) => c.name === 'item');
  items.forEach((item, i) => {
    if (!textOf(child(item, 'title')) && !textOf(child(item, 'description'))) problems.push(`item ${i + 1} has no title`);
    if (!textOf(child(item, 'link')) && !textOf(child(item, 'guid'))) problems.push(`item ${i + 1} has no link or guid`);
    const date = child(item, 'pubDate');
    if (date && !(RFC822.test(textOf(date)) && !Number.isNaN(Date.parse(textOf(date))))) {
      problems.push(`item ${i + 1} pubDate "${textOf(date)}" is not an RFC 822 date`);
    }
  });
  return { ok: problems.length === 0, items: items.length, problems: [...new Set(problems)] };
}

/* ---------- A/B and audience demo pages ---------- */

/** as plugins/experimentation toClassName */
const className = (name) => String(name || '').toLowerCase().replace(/[^0-9a-z]/gi, '-').replace(/-+/g, '-')
  .replace(/^-|-$/g, '');

const pathOf = (value) => {
  try {
    return new URL(value.trim(), 'https://x.invalid').pathname;
  } catch {
    return null;
  }
};

/**
 * The variant document the experimentation plugin shows for ?experiment=<id>/<variant> or
 * ?audience=<name>, from the page's metadata (name -> content): { kind, id, name, path } with
 * path null for the page itself (control, or an audience without a variant), plus `error` when
 * the parameter names something the page does not have.
 */
export function forcedVariant(metas, search) {
  const usp = new URLSearchParams(search || '');
  if (usp.has('experiment')) {
    const [idPart, variantPart = ''] = usp.get('experiment').split('/');
    const id = className(idPart);
    const name = className(variantPart);
    const result = {
      kind: 'experiment', id, name, path: null,
    };
    if (!metas.experiment || className(metas.experiment) !== id) return { ...result, error: 'no such experiment' };
    if (name === 'control') return result;
    const urls = String(metas['experiment-variants'] || '').split(',').map((v) => v.trim()).filter(Boolean);
    const n = Number((/^challenger-(\d+)$/.exec(name) || [])[1]);
    if (!n || !urls[n - 1]) return { ...result, error: 'no such variant' };
    return { ...result, path: pathOf(urls[n - 1]) };
  }
  if (usp.has('audience')) {
    const name = className(usp.get('audience'));
    const value = metas[`audience-${name}`];
    return {
      kind: 'audience', id: name, name, path: value ? pathOf(value) : null,
    };
  }
  return {
    kind: null, id: null, name: null, path: null,
  };
}

/* ---------- pages ---------- */

/** noindex from the X-Robots-Tag header or a robots meta tag */
export function noindex(headers, html) {
  if (/noindex/i.test(headers.get('x-robots-tag') || '')) return true;
  return /<meta\b(?=[^>]*\bname=["']?robots["']?)(?=[^>]*\bcontent=["'][^"']*noindex)[^>]*>/i.test(html || '');
}

/* ---------- output ---------- */

/** "OK    Group DE home  (212 ms)  200" */
export const formatLine = ({
  status, name, ms, detail,
}) => `${status.padEnd(5)} ${name}  (${ms} ms)${detail ? `  ${detail}` : ''}`;

/** counts per status and the exit code (1 when anything failed) */
export function summarize(results) {
  const count = (s) => results.filter((r) => r.status === s).length;
  const fail = count('FAIL');
  return {
    ok: count('OK'), warn: count('WARN'), fail, total: results.length, exitCode: fail ? 1 : 0,
  };
}
