/**
 * Pure helpers of the demo readiness check (tools/smoke/demo-check.mjs), order 35.
 * Unit tests: test/smoke-checks.test.mjs.
 */

import { pageLanguage } from '../../scripts/lang.js';
import { productRows } from '../workers/dbg-edge/src/api/eurex-products.js';

/* ---------- Eurex quotes against trading hours ---------- */

const TZ = 'Europe/Berlin';
/**
 * The trading hours (CET) of the products whose quotes the site shows, Monday to Friday except
 * Eurex holidays, from their www.eurex.com product pages (order 164, 3 Dec 2026): FDAX, FESX and
 * FGBL trade continuously 01:10-22:00, FBEU 08:00-19:00. `day`: when the European day session
 * starts; before it (01:10-08:00) www's delayed order book changes only when an order changes,
 * measured 15-24 minutes old on 3 Dec at 03:00-03:20 CET and once 42, against about 15 by day.
 */
export const EUREX_SESSIONS = {
  FDAX: { open: '01:10', close: '22:00', day: '08:00' },
  FESX: { open: '01:10', close: '22:00', day: '08:00' },
  FGBL: { open: '01:10', close: '22:00', day: '08:00' },
  FBEU: { open: '08:00', close: '19:00', day: '08:00' },
};
/**
 * thin markets (order 173): www's order book of these products may not change for hours with the
 * market open (FBEU on 3 Dec 2026: no order change from 17:26 the evening before to past 09:57,
 * www's own fragment and our copy alike)
 */
export const EUREX_THIN = new Set(['FBEU']);
const sinceFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
});
/** "2 Dec, 17:26 CET" */
const sinceText = (ms) => {
  const p = Object.fromEntries(sinceFmt.formatToParts(new Date(ms)).map(({ type, value }) => [type, value]));
  return `${p.day} ${p.month}, ${p.hour}:${p.minute} ${p.timeZoneName}`;
};
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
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

/** the last trading session that ended at or before `ms`: { start, end } in UTC ms, or null */
function lastSession(ms, session) {
  let probe = ms;
  for (let i = 0; i < 12; i += 1) {
    const l = local(probe);
    if (tradingDay(l) && (i > 0 || l.minutes >= session.close)) {
      return { start: utcOf(l.y, l.m, l.d, session.open), end: utcOf(l.y, l.m, l.d, session.close) };
    }
    probe = utcOf(l.y, l.m, l.d, 12 * 60) - 24 * 3600000; // noon of the day before
  }
  return null;
}

/**
 * Is a delayed Eurex quote as fresh as www can deliver it? { status, open, session, ageMinutes,
 * limitMinutes, rule, lastClose }
 * - fresh: the market is open and the quote is at most delay + grace minutes old; the grace is
 *   20 minutes in the day session and 45 before it (www's book changes only when an order does)
 * - closed: the market is closed (or opened less than the limit ago) and the quote is from the
 *   last session, anywhere in it (an illiquid product's book may stop changing hours before the
 *   close: FBEU's last change on 2 Dec was at 17:26, the close 19:00)
 * - unchanged (order 173, the thin products of EUREX_THIN): the market is open and the quote is
 *   from today or the last session; www shows no order change since `since`
 * - stale: older than that; missing: no valid time
 */
export function quoteFreshness(asOf, now = new Date(), {
  delayMinutes = 15, graceMinutes = 20, earlyGraceMinutes = 45, product = 'FDAX',
} = {}) {
  const hours = EUREX_SESSIONS[product] || EUREX_SESSIONS.FDAX;
  const session = { open: minutesOf(hours.open), close: minutesOf(hours.close), day: minutesOf(hours.day) };
  const t = asOf ? Date.parse(asOf) : NaN;
  const nowMs = now.getTime();
  const l = local(nowMs);
  const open = tradingDay(l) && l.minutes >= session.open && l.minutes < session.close;
  const early = open && l.minutes < session.day;
  const limit = delayMinutes + (early ? earlyGraceMinutes : graceMinutes);
  const rule = early
    ? `before ${hours.day} CET www's delayed order book changes only when an order changes: up to ${limit} min`
    : `${delayMinutes} min delayed, up to ${limit} min`;
  const base = { open, session: early ? 'early' : 'day', limitMinutes: limit, rule };
  if (Number.isNaN(t)) return { status: 'missing', ...base };
  const ageMinutes = Math.round((nowMs - t) / 60000);
  if (open && ageMinutes <= limit) return { status: 'fresh', ...base, ageMinutes };
  // closed, or open for less than the limit: a quote of the last session is what www shows
  const justOpened = open && l.minutes - session.open <= limit;
  const last = open ? lastSession(utcOf(l.y, l.m, l.d, 0), session) : lastSession(nowMs, session);
  const lastClose = last ? { lastClose: new Date(last.end).toISOString() } : {};
  if ((!open || justOpened) && last && t >= last.start) {
    return {
      status: 'closed', ...base, ageMinutes, ...lastClose,
    };
  }
  // a thin market (order 173): open, and www's book has not changed since today or the last session
  if (open && EUREX_THIN.has(product) && last && t >= last.start && t <= nowMs) {
    return {
      status: 'unchanged',
      ...base,
      rule: `a thin market: www's order book changes only when an order changes (${hours.open}-${hours.close} CET)`,
      ageMinutes,
      since: sinceText(t),
      ...lastClose,
    };
  }
  return {
    status: 'stale', ...base, ageMinutes, ...lastClose,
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

/* ---------- order 43: what was built since order 35 ---------- */

/** what an HTML answer lacks of the security headers (order 37); [] when all are there */
export function securityProblems(headers) {
  const problems = [];
  if (!/^nosniff$/i.test(headers.get('x-content-type-options') || '')) problems.push('no X-Content-Type-Options: nosniff');
  if (!headers.get('referrer-policy')) problems.push('no Referrer-Policy');
  const xfo = headers.get('x-frame-options');
  if (!xfo) problems.push('no X-Frame-Options');
  else if (!/^(SAMEORIGIN|DENY)$/i.test(xfo.trim())) problems.push(`X-Frame-Options is ${xfo}`);
  if (!/frame-ancestors/i.test(headers.get('content-security-policy') || '')) problems.push('no frame-ancestors policy');
  if (!/camera=\(\)/.test(headers.get('permissions-policy') || '')) problems.push('no Permissions-Policy (camera=())');
  return problems;
}

/** a plain http:// request answered with 301/308 to https:// on the same host, path and query kept */
export function httpsRedirectOk(from, status, location) {
  if (![301, 308].includes(Number(status)) || !location) return false;
  const want = new URL(from);
  want.protocol = 'https:';
  want.port = '';
  try {
    return new URL(location, want).href === want.href;
  } catch {
    return false;
  }
}

const XML_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
};
const unxml = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m, e) => XML_ENTITIES[e]).trim();

/** the channel's title and language (before the first item); null for what is missing */
export function rssChannel(xml) {
  const text = String(xml || '');
  const channel = text.slice(text.indexOf('<channel>'), text.includes('<item>') ? text.indexOf('<item>') : undefined);
  const pick = (tag) => {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(channel);
    return m ? unxml(m[1]) : null;
  };
  return { title: pick('title'), language: pick('language') };
}

const ENGLISH_PARTS = /\b(circulars|press releases|feed imports|news)\b/i;
const GERMAN_PARTS = /Rundschreiben|Pressemitteilungen|Importe|Meldungen/;

/** the channel title is German: German source names, none left in English */
export const germanTitle = (title) => GERMAN_PARTS.test(title || '') && !ENGLISH_PARTS.test(title || '');

/** validFrom values that more than one version shares */
export function duplicateValidFrom(items) {
  const seen = new Map();
  (items || []).forEach((i) => seen.set(i.validFrom, (seen.get(i.validFrom) || 0) + 1));
  return [...seen].filter(([, n]) => n > 1).map(([v]) => v);
}

/** the product search of the band under the Eurex stage (section aside-first), or null */
export function productSearchBand(html) {
  const text = String(html || '');
  const start = text.search(/<div class="aside-first(?:\s[^"]*)?">/);
  if (start < 0) return null;
  // the band is short: its first blocks follow the section's opening tag
  const section = text.slice(start, start + 3000);
  const m = /<div class="career-search[^"]*">[\s\S]*?<a href="([^"]*productsearch[^"]*)"[^>]*>([^<]*)<\/a>/.exec(section);
  return m ? { label: unxml(m[2]), href: unxml(m[1]) } : null;
}

/** how many blocks named `name` (with the variant class, when given) the served HTML has */
export function blockCount(html, name, variant) {
  const re = new RegExp(`<div class="${name}(?:\\s[^"]*)?"`, 'g');
  return [...String(html || '').matchAll(re)]
    .filter((m) => !variant || new RegExp(`\\b${variant}\\b`).test(m[0].slice(12))).length;
}

/** the feed a news page links (its news-feed block, the language of its path), or null */
export function newsFeedUrl(html, path) {
  const text = String(html || '');
  const start = text.search(/<div class="news-feed(?:\s[^"]*)?">/);
  if (start < 0) return null;
  const block = text.slice(start, start + 2000);
  const m = /<div>\s*source\s*<\/div>\s*<div>\s*([a-z-]+)\s*<\/div>/i.exec(block);
  const source = m ? m[1].toLowerCase() : 'all';
  const lang = String(path || '').startsWith('/dbg-de') ? 'de' : 'en';
  return `/api/news.rss?${new URLSearchParams({ source, lang })}`;
}

/** change log entries with the origin `via` */
export const viaCount = (items, via) => (items || []).filter((i) => i?.via === via).length;

/**
 * pending requests from the /schedule sheet whose requester the admin log cannot name (order 92):
 * they cannot be approved, so a schedule step in the demo would stall on them
 */
export const unprovableRequests = (items) => (items || [])
  .filter((i) => i?.status === 'pending' && i.fromSheet && i.requesterMissing)
  .map((i) => `${i.path} (request ${i.id})`);

/**
 * order 104: GET /api/status: { fail, warn }; fails when the probes stopped (no run for 15
 * minutes), warns before their very first run and for each check that is down now
 */
export function statusProblems(status, body) {
  if (status !== 200) return { fail: [`HTTP ${status}${body?.error ? ` ${body.error}` : ''}`], warn: [] };
  if (!body?.checks?.length) return { fail: ['no checks'], warn: [] };
  if (!body.checkedAt) return { fail: [], warn: ['no probe run yet (the first one within 5 minutes of a deploy)'] };
  if (!body.fresh) return { fail: [`no probe run since ${body.checkedAt} (they run every 5 minutes)`], warn: [] };
  const down = body.checks.filter((c) => c.up === false).map((c) => c.name);
  return { fail: [], warn: down.length ? [`down now: ${down.join(', ')}`] : [] };
}

// type since order 167b (page or announcement)
const CHANGE_FIELDS = ['brand', 'action', 'path', 'url', 'lang', 'at', 'type'];

/**
 * order 100: GET /api/changes answers 200 with an items list of its own fields only, and nothing
 * e-mail-like anywhere (the log's users must never reach the public feed). The problems.
 */
export function changesProblems(status, body) {
  if (status !== 200) return [`HTTP ${status}${body?.error ? ` ${body.error}` : ''}`];
  if (!Array.isArray(body?.items)) return ['no items list'];
  const problems = [...new Set(body.items.flatMap((i) => Object.keys(i).filter((k) => !CHANGE_FIELDS.includes(k))))]
    .map((k) => `unexpected field ${k}`);
  if (/[^\s"/]+@[^\s"/]+/.test(JSON.stringify(body.items))) problems.push('an e-mail-like text in the feed');
  return problems;
}

/**
 * order 99: /api/openapi.json answers 200, parses and describes OpenAPI 3.1 with the main routes.
 * The problems, empty when fine.
 */
export function openapiProblems(status, text) {
  if (status !== 200) return [`HTTP ${status}`];
  let spec;
  try {
    spec = JSON.parse(text);
  } catch (e) {
    return ['not JSON'];
  }
  const problems = [];
  if (!/^3\.1\./.test(spec?.openapi || '')) problems.push(`openapi ${spec?.openapi}, want 3.1.x`);
  ['/api/news', '/api/graphql', '/api/instruments/search']
    .forEach((p) => { if (!spec?.paths?.[p]) problems.push(`no ${p}`); });
  return problems;
}

/**
 * order 96: one request per rate-limited API group answers 200; results [{ group, status }].
 * The problems, empty when every group answered 200.
 */
export function notLimited(results) {
  if (!results?.length) return ['no requests'];
  return results.filter((r) => r.status !== 200)
    .map((r) => `${r.group}: ${r.status}${r.status === 429 ? ' (rate-limited)' : ''}`);
}

/*
 * order 95: the GraphQL endpoint answers a small query with data and refuses a mutation as
 * read-only; `answer` and `refusal` are { status, body }. The problems, empty when both are fine.
 */
export function graphqlProblems(answer, refusal) {
  const problems = [];
  const errors = answer?.body?.errors;
  if (answer?.status !== 200 || !answer.body) problems.push(`query: HTTP ${answer?.status}`);
  else if (errors?.length) problems.push(`query: ${errors[0].message}`);
  else if (!(answer.body.data?.pages?.total > 0)) problems.push('query: no pages');
  const message = refusal?.body?.errors?.[0]?.message || '';
  if (refusal?.status !== 400 || !refusal.body?.errors?.length) problems.push(`mutation: not refused (HTTP ${refusal?.status})`);
  else if (!/read-only/.test(message)) problems.push(`mutation: refused, but not as read-only (${message})`);
  return problems;
}

const asked = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric',
});

/**
 * order 95: pending approval requests asked for more than `hours` ago (rehearsal leftovers a
 * person must reject before the demo), oldest first, as "path (request id, asked dd.mm.yyyy)"
 */
export const oldPending = (items, now = Date.now(), hours = 24) => (items || [])
  .filter((i) => i?.status === 'pending' && Number.isFinite(Date.parse(i.requestedAt)))
  .filter((i) => now - Date.parse(i.requestedAt) > hours * 3600000)
  .sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt))
  .map((i) => `${i.path} (request ${i.id}, asked ${asked.format(Date.parse(i.requestedAt))})`);

/* ---------- order 49: the English demo pages ---------- */

/** the page language the browser will set: a lang metadata value, else the path (scripts/lang.js) */
export function servedLang(html, path, hostname) {
  const m = /<meta\s+name="lang"\s+content="([^"]*)"/i.exec(String(html || ''));
  return pageLanguage({ meta: m ? m[1] : '', path, hostname });
}

/** the path a nav link with exactly this text points to, or null */
export function navLinkFor(html, text) {
  const links = [...String(html || '').matchAll(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)];
  const hit = links.find(([, , label]) => label.replace(/<[^>]+>/g, '').trim() === text);
  if (!hit) return null;
  try {
    return new URL(hit[1].replace(/&amp;/g, '&'), 'https://x.invalid').pathname;
  } catch {
    return null;
  }
}

/** "de = en" for each pair the language map sheet does not have */
export function missingPairs(sheet, pairs) {
  const rows = Array.isArray(sheet?.data) ? sheet.data : [];
  return pairs.filter(([de, en]) => !rows.some((r) => r.de === de && r.en === en)).map(([de, en]) => `${de} = ${en}`);
}

/** the served source-line code formats English dates in UK style (formatAsOf, en-GB, 24-hour) */
export const hasUkFormatter = (js) => /formatAsOf/.test(js) && /'en-GB'/.test(js) && /hourCycle:\s*'h23'/.test(js);

/* ---------- order 56: nav and footer keep visitors on the showcase ---------- */

/** the showcase path of a www path: decoded, lower case, no diacritics, `.html` and end slash gone */
export function showcasePath(pathname) {
  let p = String(pathname || '');
  try {
    p = decodeURIComponent(p);
  } catch {
    // keep it encoded
  }
  p = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\.html$/, '');
  p = p.split('/').map((s) => s.replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')).join('/');
  return p.replace(/\/+$/, '') || '/';
}

const WWW = [
  { host: /^(www\.)?deutsche-boerse\.com$/i, path: /^\/dbg-(de|en)(\/|$)/i, index: 0 },
  { host: /^(www\.)?eurex\.com$/i, path: /^\/ex-en(\/|$)/i, index: 1 },
];

/**
 * the www pages a nav or footer links to, each once in link order: those the showcase has (group
 * links in the group index, www.eurex.com/ex-en links in the Eurex index) and those it does not
 * have yet; other hosts, other languages, files and relative links are not counted
 */
export function wwwLinks(html, groupPaths, eurexPaths) {
  const indexes = [new Set(groupPaths || []), new Set(eurexPaths || [])];
  const onShowcase = [];
  const missing = [];
  [...String(html || '').matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi)].forEach(([, href]) => {
    let url;
    try {
      url = new URL(href.replace(/&amp;/g, '&'));
    } catch {
      return;
    }
    const brand = WWW.find((b) => b.host.test(url.hostname) && b.path.test(url.pathname));
    if (!brand || /\.(?!html$)[a-z0-9]{2,5}$/i.test(url.pathname)) return;
    const path = showcasePath(url.pathname);
    const list = indexes[brand.index].has(path) ? onShowcase : missing;
    if (!onShowcase.includes(path) && !missing.includes(path)) list.push(path);
  });
  return { onShowcase, missing };
}

/* ---------- order 60: the instrument import refuses a faulty file, without a write ---------- */

/** one row whose ISIN can never be valid (dashes): the import refuses it before any D1 query */
export const REFUSED_CSV = 'isin,name,type,venue\nQZ-CHECK-000,Readiness check (never stored),Knock-out,Frankfurt\n';

/** the answer refuses the whole file for its row 2 (400 bad-feed) */
export const refusedWhole = (status, body) => status === 400 && body?.error === 'bad-feed'
  && /^row 2: /.test(body?.message || '');

/* ---------- order 68: the live IR announcement lists ---------- */

/** the IR sources of /api/news and their list pages on the showcase: [source, German, English] */
export const IR_LISTS = [
  ['dbg-ad-hoc', '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen', '/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements'],
  ['dbg-voting-rights', '/dbg-de/investor-relations/mitteilungen-und-services/stimmrechtsmitteilungen', '/dbg-en/investor-relations/announcements-and-services/notifications-of-major-holdings'],
  ['dbg-regulatory', '/dbg-de/investor-relations/mitteilungen-und-services/sonstige-regulatorische-meldungen', '/dbg-en/investor-relations/announcements-and-services/other-regulatory-announcements'],
];

/** how many entries of a /api/news answer belong to `source` and have a title, an http(s) link and a date */
export const newsEntries = (body, source) => (Array.isArray(body?.items) ? body.items : [])
  .filter((i) => i?.source === source && String(i.title || '').trim() && /^https?:\/\//.test(i.url || '') && i.date)
  .length;

/** the www links not on the showcase (wwwLinks().missing), split into kept on www on purpose and unknown */
export function keptOnWww(missing, kept) {
  const list = missing || [];
  return { kept: list.filter((p) => kept.has(p)), unknown: list.filter((p) => !kept.has(p)) };
}

/* ---------- order 83: the dark site ---------- */

const DARK_LANGS = { dbg: ['de', 'en'], eurex: ['en'] };

/** the dark-site lines of the readiness check from GET /api/darksite: [{ name, status, detail }] */
export function darksiteVerdicts(status, now = Date.now()) {
  const out = [];
  Object.entries(DARK_LANGS).forEach(([brand]) => {
    const b = status?.brands?.[brand];
    const name = `Dark site off: ${brand}`;
    if (!b) out.push({ name, status: 'FAIL', detail: 'no answer from /api/darksite' });
    else if (b.on) out.push({ name, status: 'FAIL', detail: `on by the ${b.source || 'switch'}${b.since ? ` since ${b.since}` : ''}` });
    else out.push({ name, status: 'OK', detail: 'off' });
  });
  Object.entries(DARK_LANGS).forEach(([brand, langs]) => {
    const name = `Dark-site copy: ${brand} (${langs.join(', ')})`;
    if (!status) { out.push({ name, status: 'FAIL', detail: 'no answer from /api/darksite' }); return; }
    const have = (status.copies || []).filter((c) => c.brand === brand);
    const missing = langs.filter((l) => !have.some((c) => c.lang === l));
    if (missing.length) { out.push({ name, status: 'FAIL', detail: `missing: ${missing.join(', ')}` }); return; }
    const oldest = Math.max(...have.map((c) => now - Date.parse(c.fetchedAt)));
    const minutes = Math.round(oldest / 60000);
    if (oldest > 30 * 60000) out.push({ name, status: 'WARN', detail: `the oldest copy is ${minutes} min old: is the cron running?` });
    else out.push({ name, status: 'OK', detail: `${have.length} copies, the oldest ${minutes} min old` });
  });
  return out;
}

/* ---------- order 116: tonight's additions (orders 108-114) ---------- */

/**
 * dbg-nextjs (order 108, headers order 116): HTTP 200, noindex (header or meta), the security
 * headers of the brand hosts and a CSP with script-src and HSTS. The problems, empty when fine.
 */
export function nextjsProblems(status, headers, html) {
  if (status !== 200) return [`HTTP ${status}`];
  const problems = [];
  if (!noindex(headers, html)) problems.push('not noindex');
  problems.push(...securityProblems(headers));
  if (!/script-src/i.test(headers.get('content-security-policy') || '')) problems.push('no Content-Security-Policy with script-src');
  if (!/max-age=\d+/i.test(headers.get('strict-transport-security') || '')) problems.push('no Strict-Transport-Security');
  return problems;
}

/** the cost a GraphQL answer says it counted (x-rate-limit: "graphql; cost=11; counted"), or null */
export const rateCost = (header) => {
  const m = /cost=(\d+)/.exec(header || '');
  return m ? Number(m[1]) : null;
};

/**
 * order 111/116: GraphQL page(path:) { content } answers with items, at least one block with a
 * structured form, counted at cost 11; answer is { status, body, rate }. The problems.
 */
export function pageContentProblems({ status, body, rate }) {
  if (status !== 200 || body?.errors?.length) return [`HTTP ${status}${body?.errors?.length ? `: ${body.errors[0].message}` : ''}`];
  const page = body?.data?.page;
  if (!page) return ['no page'];
  const items = page.content?.items || [];
  if (!items.length) return ['no content items'];
  const problems = [];
  if (!items.some((i) => i.form && (i.entries?.length || i.table || i.feed || i.video))) problems.push('no structured block');
  const cost = rateCost(rate);
  if (cost !== 11) problems.push(`cost ${cost}, want 11`);
  return problems;
}

/**
 * order 113: /api/changes keeps its log reads 60 s, so a second request a few seconds later
 * answers from the cache (a few ms instead of a log read); first and second are { tookMs, colo }.
 * The Cache API is per Cloudflare location: a slow second answer from another location is a
 * warning. { status: OK | WARN | FAIL, detail }
 */
export function changesCacheVerdict(first, second, fastMs = 250, maxAgeS = 180) {
  // order 144: since order 142 the fast answer is the cron's copy in D1 (x-changes-age, at most
  // 180 s old), from every location and at any duration
  if (Number.isFinite(second.age) && second.age > 0) {
    if (second.age <= maxAgeS) {
      return { status: 'OK', detail: `first ${first.tookMs} ms, second ${second.tookMs} ms (${second.colo}, from the cron's copy, ${second.age} s old)` };
    }
    return { status: 'FAIL', detail: `second request from a copy ${second.age} s old: over the limit of ${maxAgeS} s (the cron does not refresh it)` };
  }
  if (second.tookMs <= fastMs) {
    return { status: 'OK', detail: `first ${first.tookMs} ms, second ${second.tookMs} ms (${second.colo}, from the cache)` };
  }
  if (first.colo !== second.colo) {
    return { status: 'WARN', detail: `second request ${second.tookMs} ms, but from another Cloudflare location (${first.colo}, then ${second.colo}): each keeps its own cache` };
  }
  return { status: 'FAIL', detail: `second request ${second.tookMs} ms in the same location (${second.colo}): not from the cache or the copy` };
}

/** order 144: the age of an /api/changes answer from x-changes-age (seconds), or null */
export function changesAge(headers) {
  const raw = headers?.get?.('x-changes-age');
  return raw !== null && raw !== undefined && /^\d+$/.test(String(raw)) ? Number(raw) : null;
}

/**
 * order 114: a press list asked for more than its first page answers more than 10 items, with
 * total and more (www has more than the 12 months) and showcaseUrl on every item. The problems.
 */
export function pressListProblems(body) {
  const items = Array.isArray(body?.items) ? body.items : [];
  const problems = [];
  if (items.length <= 10) problems.push(`${items.length} items, want more than 10`);
  if (!Number.isFinite(body?.total)) problems.push('no total');
  if (body?.more !== true) problems.push('more is not true');
  if (items.some((i) => !('showcaseUrl' in i))) problems.push('items without showcaseUrl');
  return problems;
}

/**
 * order 125: a public copy (/api/docs, /api/docs.md, /api/types/…, /api/examples/nextjs/…) answers
 * 200 with its content type, an ETag where `etag` is asked, and the text it must contain.
 * The problems, empty when fine.
 */
export function copyProblems(status, headers, text, { type, etag = false, contains = null } = {}) {
  if (status !== 200) return [`HTTP ${status}`];
  const problems = [];
  const got = headers.get('content-type') || '';
  if (!got.startsWith(type)) problems.push(`content-type ${got}, want ${type}`);
  if (etag && !headers.get('etag')) problems.push('no ETag');
  if (contains && !String(text).includes(contains)) problems.push(`does not contain "${contains}"`);
  return problems;
}

/**
 * order 129: the Eurex product sheet (DA dbg-eurex /data/eurex-products, ema-adobe's order 126)
 * gives at least 4 valid products by the Worker's own check, and FBEU answers with rows.
 * { problems, products (the valid codes) }
 */
export function eurexProductsProblems(sheet, fbeu) {
  const problems = [];
  let products = [];
  if (!sheet || typeof sheet !== 'object') problems.push('the sheet did not answer as JSON');
  else {
    products = Object.keys(productRows(sheet).products);
    if (products.length < 4) problems.push(`${products.length} valid products in the sheet, want at least 4`);
  }
  if (!fbeu || typeof fbeu !== 'object') problems.push('FBEU did not answer as JSON');
  else if (!Array.isArray(fbeu.expiries) || !fbeu.expiries.length) problems.push('FBEU answered without rows');
  return { problems, products };
}

/**
 * order 132: an SBOM at /api/sbom/{name}.json is CycloneDX JSON with components and the hash of
 * what it was made from. { problems, components }
 */
export function sbomProblems(text) {
  let bom;
  try {
    bom = JSON.parse(text);
  } catch {
    return { problems: ['not JSON'], components: 0 };
  }
  const problems = [];
  if (bom?.bomFormat !== 'CycloneDX') problems.push(`bomFormat ${bom?.bomFormat}, want CycloneDX`);
  const components = Array.isArray(bom?.components) ? bom.components.length : 0;
  if (!components) problems.push('no components');
  if (!bom?.metadata?.properties?.some((p) => p.name === 'dbg:source-sha256' && /^[0-9a-f]{64}$/.test(p.value))) problems.push('no source hash');
  return { problems, components };
}

/**
 * order 134: the hreflang alternates of a group page with a twin, in its head (as the Worker
 * writes them): de and en to the pair, x-default to the German page. The problems, empty when fine.
 */
export function alternatesProblems(html, pair, host, { xDefault = 'de' } = {}) {
  const head = String(html).split(/<\/head>/i)[0];
  const found = {};
  [...head.matchAll(/<link\b[^>]*\brel="alternate"[^>]*>/gi)].forEach(([tag]) => {
    const lang = /\bhreflang="([^"]+)"/i.exec(tag)?.[1];
    const href = /\bhref="([^"]+)"/i.exec(tag)?.[1];
    if (lang && href && !found[lang]) found[lang] = href.replace(/&amp;/g, '&');
  });
  // x-default: the group's German page; Eurex's English page (order 138)
  const want = { de: pair.de, en: pair.en, 'x-default': pair[xDefault] };
  return Object.entries(want).flatMap(([lang, path]) => {
    const url = `https://${host}${path}`;
    if (!found[lang]) return [`no hreflang="${lang}"`];
    return found[lang] === url ? [] : [`hreflang="${lang}" is ${found[lang]}, want ${url}`];
  });
}

/**
 * order 138: the first pair of German and English Eurex pages in the Eurex language map
 * ({ data: [{ de, en }] }), or null while there is none (then the readiness line skips)
 */
export function eurexPair(map) {
  const row = (map?.data || []).find((r) => /^\/ex-de(\/|$)/.test(r?.de || '') && /^\/ex-en(\/|$)/.test(r?.en || ''));
  return row ? { de: row.de, en: row.en } : null;
}

/**
 * order 144: /api/service-status answers www's three tabs, Reports and Systems each with at least
 * one table with rows, and an asOf. The problems, empty when fine.
 */
export function serviceStatusProblems(body) {
  if (!body || typeof body !== 'object') return ['not JSON'];
  const problems = [];
  const tabs = Array.isArray(body.tabs) ? body.tabs : [];
  if (tabs.length !== 3) problems.push(`3 tabs expected, ${tabs.length}`);
  tabs.filter((t) => ['reports', 'systems'].includes(t.id)).forEach((t) => {
    const rows = (t.sections || []).flatMap((s) => s.groups || []).filter((g) => (g.rows || []).length);
    if (!rows.length) problems.push(`${t.id}: no tables`);
  });
  if (!body.meta?.asOf) problems.push('no asOf');
  return problems;
}

/**
 * order 145: /api/version after a deploy. Without an expected commit (a run by hand or on the
 * schedule) it says what is serving. With one (the run after Deploy dbg-edge: its head_sha and when
 * it finished): that commit OK; another one deployed after that deploy finished WARN (a newer
 * deploy is serving); anything else FAIL (the deploy did not go out).
 */
export function versionVerdict(body, { expected = null, finishedAt = null } = {}) {
  if (!body?.commit) return { status: 'FAIL', detail: '/api/version names no commit (deployed without the version vars?)' };
  const short = body.shortCommit || body.commit.slice(0, 7);
  if (!expected) return { status: 'OK', detail: `serving ${short}, deployed ${body.deployedAt || '?'} (run ${body.runId || '?'})` };
  if (body.commit === expected) return { status: 'OK', detail: `serving ${short}, the commit of this deploy (run ${body.runId || '?'})` };
  if (finishedAt && body.deployedAt && Date.parse(body.deployedAt) > Date.parse(finishedAt)) {
    return { status: 'WARN', detail: `serving ${short}, deployed ${body.deployedAt} after this deploy of ${expected.slice(0, 7)}: a newer deploy is live` };
  }
  return { status: 'FAIL', detail: `serving ${short} (deployed ${body.deployedAt || '?'}), not ${expected.slice(0, 7)} of this deploy: it did not go out` };
}

/**
 * order 149: German Eurex live. The Eurex language map has rows, and the first pair's German
 * page answers /api/content with lang de and its English alternate. The problems.
 */
export function eurexGermanProblems({ rows, content }) {
  const pair = eurexPair({ data: rows || [] });
  if (!pair) return ['the Eurex language map has no rows'];
  if (!content) return [`/api/content${pair.de} did not answer`];
  const problems = [];
  if (content.lang !== 'de') problems.push(`${pair.de} answers lang ${content.lang}, want de`);
  if (!(content.alternates || []).some((a) => a.lang === 'en' && a.path === pair.en)) problems.push(`${pair.de} has no English alternate ${pair.en}`);
  return problems;
}

/**
 * order 149: the /ex-de pages in the dbg-eurex query index (at least minPages, all lang de), every
 * pair of the map in the sitemap with its alternates (the German page names its English twin),
 * no nav or footer fragments in the sitemap. { problems, pages }
 */
export function eurexGermanIndexProblems({
  index, sitemap, rows, minPages = 50,
}) {
  const problems = [];
  const de = (index || []).filter((r) => /^\/ex-de(\/|$)/.test(r.path || ''));
  if (de.length < minPages) problems.push(`${de.length} /ex-de pages in the index, want at least ${minPages}`);
  const wrong = de.filter((r) => r.lang !== 'de').length;
  if (wrong) problems.push(`${wrong} /ex-de pages with another lang than de`);
  const blocks = String(sitemap || '').split('<url>').slice(1);
  const missing = (rows || []).filter((r) => /^\/ex-de/.test(r.de || '')).filter((r) => !blocks.some((b) => b.includes(`${r.de}</loc>`)
    && new RegExp(`hreflang="en" href="[^"]*${r.en.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"`).test(b)));
  if (missing.length) problems.push(`${missing.length} map pairs without alternates in the sitemap (${missing.slice(0, 3).map((r) => r.de).join(', ')})`);
  const fragments = blocks.map((b) => /<loc>https?:\/\/[^/]+([^<]*)<\/loc>/.exec(b)?.[1]).filter((p) => p && /(^|\/)(nav|footer)$/.test(p));
  if (fragments.length) problems.push(`the sitemap lists fragments: ${fragments.join(', ')}`);
  return { problems, pages: de.length };
}

/**
 * order 154: the site search over the page text. A word that is only in a page's text (not its
 * title, description or path) finds that page, with a snippet. { status, detail }: WARN while the
 * backfill has not reached every page yet, FAIL when the table has no text at all.
 */
export function bodySearchVerdict(body, { path, word }) {
  if (!body || !Array.isArray(body.items)) return { status: 'FAIL', detail: '/api/search did not answer as JSON' };
  const { pages = 0, bodyPages = 0 } = body.index || {};
  const filled = `${bodyPages} of ${pages} pages with their text`;
  const hit = body.items.find((i) => i.path === path);
  if (hit?.snippet?.text) {
    return { status: 'OK', detail: `"${word}" finds ${path} from its text ("${hit.snippet.text.slice(0, 60)}…"); ${filled}` };
  }
  if (hit) return { status: 'FAIL', detail: `"${word}" finds ${path} without a snippet (not from its text); ${filled}` };
  if (!bodyPages) return { status: 'FAIL', detail: `no page text in the table (${filled}): the cron does not fill it` };
  if (bodyPages < pages) return { status: 'WARN', detail: `"${word}" does not find ${path} yet: the backfill is running (${filled})` };
  return { status: 'FAIL', detail: `"${word}" does not find ${path} (${body.total} results; ${filled})` };
}

/** order 158: the ad-hoc list's floor when the check cannot read www (www showed 43 and 40) */
export const AD_HOC_FLOOR = 40;

/**
 * order 158: the German ad-hoc list in /api/news holds at least what www's list shows (read at
 * check time), or the floor when www did not answer; WARN when www lists more than the 300 the
 * API holds (then the list is no longer read whole)
 */
export function adHocDepthVerdict({ items, wwwTotal = null, wwwStatus = null }) {
  if (Number.isInteger(wwwTotal)) {
    if (wwwTotal > 300) return { status: 'WARN', detail: `www shows ${wwwTotal}, more than the 300 /api/news holds: read with the 3-year cut` };
    if (items >= wwwTotal) return { status: 'OK', detail: `${items} entries, www shows ${wwwTotal}` };
    return { status: 'FAIL', detail: `${items} entries, www shows ${wwwTotal}` };
  }
  const why = `www not read${wwwStatus ? ` (HTTP ${wwwStatus})` : ''}: floor ${AD_HOC_FLOOR}`;
  return items >= AD_HOC_FLOOR
    ? { status: 'OK', detail: `${items} entries; ${why}` }
    : { status: 'FAIL', detail: `${items} entries; ${why}` };
}

/**
 * order 158: the site search block asks for 20 a page; two pages of 20 must be the first 40 of
 * one page of 50, in the same order, with the same total
 */
export function searchPagingVerdict(fifty, first, second) {
  if (![fifty, first, second].every((b) => b && Array.isArray(b.items))) return { status: 'FAIL', detail: '/api/search did not answer as JSON' };
  if (first.items.length !== Math.min(20, first.total)) return { status: 'FAIL', detail: `limit 20 answered ${first.items.length} items` };
  if (new Set([fifty.total, first.total, second.total]).size !== 1) return { status: 'FAIL', detail: `totals differ: ${fifty.total}, ${first.total}, ${second.total}` };
  const paged = [...first.items, ...second.items].map((i) => i.path);
  const whole = fifty.items.slice(0, paged.length).map((i) => i.path);
  const at = paged.findIndex((p, i) => p !== whole[i]);
  if (at !== -1) return { status: 'FAIL', detail: `result ${at + 1} differs: ${paged[at]} paged, ${whole[at]} at once` };
  return { status: 'OK', detail: `${fifty.total} results; offsets 0 and 20 by 20 equal the first ${paged.length} of 50` };
}

const CONNECTOR_NAMES = ['csv', 'xls', 'zip-csv', 'pdf-as-is'];

/**
 * order 161: the import plans from /api/status importPlans: the runner read the sheet in the last
 * 5 minutes (rows read), the four connectors are registered (xls and pdf-as-is not built until
 * order 162); invalid rows WARN
 */
export function importPlansVerdict(plans, now = Date.now()) {
  if (!plans || !Array.isArray(plans.connectors)) return { status: 'FAIL', detail: '/api/status has no importPlans' };
  const names = plans.connectors.map((c) => c.name);
  const missing = CONNECTOR_NAMES.filter((n) => !names.includes(n));
  if (missing.length) return { status: 'FAIL', detail: `connectors not registered: ${missing.join(', ')}` };
  const [last] = plans.minutes || [];
  if (!last || now - Date.parse(last.at) > 5 * 60000) {
    return { status: 'FAIL', detail: `the plan runner has not run since ${last?.at || 'ever'}` };
  }
  if (!last.plans) return { status: 'FAIL', detail: 'the runner read no rows of /import-plans' };
  const list = plans.connectors.map((c) => (c.ready ? c.name : `${c.name} (order 162)`)).join(', ');
  const detail = `${last.plans} plans read (${last.active} active), connectors ${list}; last minute: `
    + `${last.ran} run, ${last.waiting} waiting, ${last.subrequests} subrequests`;
  if (last.invalid) return { status: 'WARN', detail: `${last.invalid} invalid rows in /import-plans; ${detail}` };
  return { status: 'OK', detail };
}

/** order 161: the Eurex product list plan keeps the product search's Eurex rows (about 3,060) */
export const EUREX_PRODUCTS_FLOOR = 3000;

export function eurexProductsVerdict(total) {
  if (!Number.isInteger(total)) return { status: 'FAIL', detail: 'the product search did not answer a Eurex count' };
  const text = `${total.toLocaleString('en-US')} Eurex products in the product search`;
  return total >= EUREX_PRODUCTS_FLOOR
    ? { status: 'OK', detail: text }
    : { status: 'FAIL', detail: `${text}, at least ${EUREX_PRODUCTS_FLOOR.toLocaleString('en-US')} expected` };
}

/** order 162: the market data vendor list (Import Center plans 367 and 250) holds about 129 vendors */
export const VENDORS_FLOOR = 100;

export function vendorListVerdict(body) {
  if (!body?.counts) return { status: 'FAIL', detail: '/api/vendors did not answer a vendor list' };
  const {
    vendors = 0, named = 0, products = 0, pairs = 0,
  } = body.counts;
  if (!body.sources?.files?.length) {
    return { status: 'WARN', detail: 'the vendor list files (plans 367 and 250) have not been dropped yet' };
  }
  // order 198: where the names come from: the vendor master (plan 187) or the public vendor list
  const { fromMaster = 0, fromPublic = named - fromMaster } = body.counts;
  const detail = `${vendors} vendors (${named} named: ${fromMaster} from the vendor master, ${fromPublic} from the public vendor list), `
    + `${products} products, ${pairs.toLocaleString('en-US')} vendor products`;
  return vendors >= VENDORS_FLOOR
    ? { status: 'OK', detail }
    : { status: 'FAIL', detail: `${detail}; at least ${VENDORS_FLOOR} vendors expected` };
}

/** order 162: the current suspensions (plan 394) and the daily notice PDF (read once a day) */
export function suspensionsVerdict(body, now = Date.now()) {
  if (!body || !Array.isArray(body.rows)) return { status: 'FAIL', detail: '/api/suspensions did not answer a list' };
  const n = body.rows.length;
  const notices = body.notices?.length || 0;
  const list = notices
    ? `${n} suspension${n === 1 ? '' : 's'} of ${body.date} (${notices} notice${notices === 1 ? '' : 's'})`
    : 'no suspension file (plan 394) dropped yet';
  if (!body.pdf) return { status: 'WARN', detail: `${list}; no daily notice PDF read yet` };
  const days = (t) => Math.floor((now - Date.parse(t)) / 86400000);
  const pdf = `daily notice PDF of ${body.pdf.date}, read ${String(body.pdf.read).slice(0, 10)}`;
  // order 210: checked (the plan looked at www, also without a change) tells unchanged from not read
  const { checked } = body.pdf;
  if (checked && days(checked) > 4) return { status: 'WARN', detail: `${list}; ${pdf}: not read for ${days(checked)} days` };
  if (!checked && days(body.pdf.read) > 4) return { status: 'WARN', detail: `${list}; ${pdf}: read ${days(body.pdf.read)} days ago` };
  if (checked && days(body.pdf.read) > 4) {
    const since = String(body.pdf.read).slice(0, 10);
    return { status: notices ? 'OK' : 'WARN', detail: `${list}; daily notice PDF of ${body.pdf.date}, unchanged at www since ${since}, checked ${String(checked).slice(0, 10)}` };
  }
  return { status: notices ? 'OK' : 'WARN', detail: `${list}; ${pdf}` };
}

/**
 * order 166b: the faulty showcase file for the drop field (plan 394): { status, name, error } of
 * GET /api/import/sample/suspensions-faulty (its HTTP status, its x-file-name) and of the
 * connector run on it (plan 394's connector, mapping and row check; the refusal's message, null
 * when it was accepted). OK when it is offered in DBG's naming and refused for a bad ISIN.
 */
export function faultyFileVerdict(r) {
  const { status, name, error } = r || {};
  if (status !== 200) return { status: 'FAIL', detail: `the faulty example file is not offered (HTTP ${status ?? '-'})` };
  if (!/^\d{6}_394_.+_\d{6}_\d+\.xlsx?$/.test(name || '')) return { status: 'FAIL', detail: `${name}: not in DBG's naming (HHMMSS_394_<name>_<yymmdd>_<n>.xls)` };
  if (!error) return { status: 'FAIL', detail: `${name}: the connector accepted it` };
  const why = (/(row \d+: \S+ is no valid ISIN.*)$/.exec(error) || [])[1];
  if (!why) return { status: 'FAIL', detail: `${name}: refused, but not for a bad ISIN: ${error}` };
  return { status: 'OK', detail: `offered as ${name}; refused by the connector: ${why}` };
}

/**
 * order 167: the IR announcement plan (9600) from /api/status importPlans.announcements, its last
 * run: { at, ok, total, copied, exists, failed, left, limit, stopped }. Read and run in the last
 * hour (it runs every 15 minutes), else FAIL; www stopped it (403, 429): FAIL with www's answer;
 * the pilot (a limit per list) and a backfill still running WARN; all copied OK.
 */
/**
 * order 203: the Eurex circulars plan (/api/status importPlans.circulars): copied of total, the
 * pages that already were pages of the site, failed, left; WARN while some are left or before its
 * first run (the plan waits for its publish key on dbg-eurex), FAIL when the last run stopped or
 * is more than an hour old
 */
export function circularPlanVerdict(s, now = Date.now()) {
  if (!s || !s.at) return { status: 'WARN', detail: 'the circulars plan has not run yet (inactive in /import-plans, or no publish key for dbg-eurex)' };
  const age = Math.round((now - Date.parse(s.at)) / 60000);
  const counts = `circulars: ${s.copied || 0} of ${s.total || 0} copied`
    + `${s.exists ? `, ${s.exists} already a page of the site` : ''}${s.failed ? `, ${s.failed} failed` : ''}`
    + `${s.left > 0 ? `, ${s.left} left` : ''}${s.limit ? ` (pilot: at most ${s.limit})` : ''}`
    + `${pdfLine(s.pdfs)}`;
  if (!s.ok) return { status: 'FAIL', detail: `${s.stopped || s.error || 'the last run failed'}; ${counts}` };
  if (age > 60) return { status: 'FAIL', detail: `the circulars plan has not run for ${age} min; ${counts}` };
  return { status: s.left > 0 || s.pdfs?.left > 0 ? 'WARN' : 'OK', detail: `${counts}; last run ${age} min ago` };
}

/** order 203b: the circulars' attachment PDFs on the readiness line */
function pdfLine(p) {
  if (!p) return '';
  return `; PDFs: ${p.copied} of ${p.total} copied (${(p.bytes / 1048576).toFixed(1)} MB)`
    + `${p.failed ? `, ${p.failed} failed` : ''}${p.left > 0 ? `, ${p.left} left` : ''}`
    + `${p.large ? `, ${p.large} too large for a copy (a link to www)` : ''}`;
}

export function announcementPlanVerdict(s, now = Date.now()) {
  if (!s || !s.at) return { status: 'FAIL', detail: 'the announcement plan has not run (no plan 9600 in /import-plans, or not active)' };
  const age = Math.round((now - Date.parse(s.at)) / 60000);
  const counts = `${(s.copied || 0).toLocaleString('en-US')} of ${(s.total || 0).toLocaleString('en-US')} details copied`
    + `${s.exists ? `, ${s.exists} already a page of the site` : ''}`
    + `${s.released ? `, ${s.released} handed back to editors` : ''}${s.failed ? `, ${s.failed} failed` : ''}`;
  const detail = `${counts}; last run ${age} min ago`;
  if (age > 60) return { status: 'FAIL', detail: `the plan has not run for ${age} min; ${counts}` };
  if (!s.ok) return { status: 'FAIL', detail: `${s.stopped || s.error || 'the last run failed'}; ${counts}` };
  // order 184: a list the last run read only partly (its counts are held from the last full read)
  if (Array.isArray(s.partial) && s.partial.length) {
    const lists = s.partial.map((x) => `${x.list} only partly: ${x.read} of ${x.lastFull ?? x.www ?? '?'} items (last full read ${x.lastFull ?? 'none yet'}${x.failed ? `; www answered ${x.failed}` : ''})`).join(', ');
    return { status: 'WARN', detail: `last run read ${lists}; counts held from the last full read; ${detail}` };
  }
  if (s.limit) return { status: 'WARN', detail: `pilot: ${s.limit} per list; ${detail}` };
  if (s.left > 0) return { status: 'WARN', detail: `backfill: ${s.left.toLocaleString('en-US')} left; ${detail}` };
  // order 190: the items only www's sitemaps list, apart from the list items, and the copies
  // waiting for the IR sign-up teaser; either warns while some are left
  const lines = [];
  const m = s.sitemap;
  if (m) {
    lines.push({
      left: m.left > 0,
      text: `sitemap items: ${m.copied} of ${m.total} copied${m.gone ? `, ${m.gone} gone` : ''}`
        + `${m.exists ? `, ${m.exists} already a page of the site` : ''}${m.failed ? `, ${m.failed} failed` : ''}`
        + `${m.left > 0 ? `, ${m.left} left` : ''}${m.cap ? ` (pilot: at most ${m.cap})` : ''}`,
    });
  }
  const f = s.refresh;
  if (f) {
    lines.push({
      left: f.left > 0,
      text: `sign-up teaser: ${f.refreshed} of ${f.total} copies refreshed`
        + `${f.failed ? `, ${f.failed} failed this run` : ''}${f.left > 0 ? `, ${f.left} left` : ''}`
        + `${f.waiting ? `, waiting for room in the change log (${f.waiting.logPages} of ${f.waiting.maxPages} pages)` : ''}`
        + `${f.cap ? ` (pilot: at most ${f.cap})` : ''}`,
    });
  }
  if (!lines.length) return { status: 'OK', detail };
  const waiting = lines.filter((l) => l.left).map((l) => l.text);
  const done = lines.filter((l) => !l.left).map((l) => l.text);
  if (waiting.length) return { status: 'WARN', detail: [...waiting, detail, ...done].join('; ') };
  return { status: 'OK', detail: [detail, ...done].join('; ') };
}

/**
 * order 167: the newest item of each IR list (/api/news, [{ source, lang, item }]) has its page
 * on the showcase (showcaseUrl), else it still links to www
 */
export function announcementNewestVerdict(lists) {
  const missing = lists.filter((l) => !l.item?.showcaseUrl);
  const detail = `${lists.length - missing.length} of ${lists.length} newest items have their page`;
  if (!missing.length) return { status: 'OK', detail };
  const which = missing.map((l) => `${l.source} ${l.lang}: ${l.item?.title || 'no item'}`).join('; ');
  return { status: 'FAIL', detail: `${detail}; links to www: ${which}` };
}

/**
 * order 175: how deep the publish feed's admin log read reaches (/api/status changesLog, per site
 * the cron's last full read): OK while it covers the 24-hour window, WARN from 8 of the 10 pages
 * or without counts yet, FAIL when the page cap cut it (entries of the window may be missing;
 * /api/changes then says truncatedBy log)
 */
export const LOG_PAGE_CAP = 10;

export function changesLogVerdict(log) {
  const sites = Object.entries(log || {});
  if (!sites.length) return { status: 'WARN', detail: '/api/status has no changesLog' };
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const when = (iso) => day.format(new Date(iso)).replace(',', '');
  let status = 'OK';
  const parts = sites.map(([site, s]) => {
    const f = s?.fullRead;
    if (!f) {
      if (status === 'OK') status = 'WARN';
      return `${site} no full read counted yet`;
    }
    if (f.cut) {
      status = 'FAIL';
      return `${site} cut at ${f.pages} pages (back to ${when(f.oldest)} UTC only)`;
    }
    if (f.pages >= LOG_PAGE_CAP - 2 && status === 'OK') status = 'WARN';
    const per = Math.max(...(f.entriesPerPage || [0])).toLocaleString('en-US');
    return `${site} ${f.pages} of ${LOG_PAGE_CAP} log pages (${per} entries a page), back to ${when(f.oldest)} UTC`;
  });
  return { status, detail: parts.join('; ') };
}
