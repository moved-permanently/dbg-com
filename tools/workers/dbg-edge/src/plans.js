/**
 * Import plans: editors list the feeds to import, how often and whether they are on, in the DA
 * sheet /import-plans (columns "plan", "feed", "every" such as 15m, 6h or 1d, "active" yes or no)
 * and preview the sheet. The one-minute cron reads the previewed sheet and runs every active plan
 * whose interval has passed since its last run (a failed run is tried again after 15 minutes at
 * the latest). Runs are kept in D1 IMPORTS (table plan_runs) and listed with the other imports.
 *
 * Feed "xetra-instruments": Deutsche Börse's public list of all instruments tradable on Xetra
 * (updated every exchange day). The current file is linked from the Downloads page (its path
 * changes with every file). Its active instruments are compared, line by line (one ISIN can trade
 * on several lines, one per currency; the mnemonic tells them apart), with the real Xetra rows of
 * the product search: new lines are added, changed ones updated, those no longer listed (and any
 * line the database holds twice) removed. A file
 * that would remove or change more than a tenth of them (and more than 50) is refused as a whole.
 *
 * GET /api/import/plans lists the plans with their state; POST /api/import/plans/run?plan= runs
 * one now. Both need the sign-in or the import token (import/index.js).
 */
import { ApiError } from './api/http.js';
import { instruments as searchInstruments } from './api/instruments.js';
import { writeAll, indexed } from './import/instruments.js';
import { searchChanged } from './api/search-cache.js';
import { outbound } from './outbound.js';
import { TARGETS, targetNames } from './import/plan-targets.js';
import { parseMapping, applyMapping } from './import/mapping.js';
import { fileNameParts, parseNamePattern, patternRoute } from './import/file-name.js';
import { CONNECTORS, connectorNames, runConnector } from './import/connectors.js';
import { bytesSource } from './import/sources.js';
import { wholeReadRefusal } from './import/drop-store.js';
// order 162: the xls and pdf-as-is connectors and the vendor list, suspension and file targets
import './import/formats.js';
import { announcementStatus } from './import/announcement-plan.js';
import { circularStatus } from './import/circular-plan.js';
// order 209: the Eurex print reports (connector eurex-trading-report, target eurex-trading-volumes)
import './import/trading-plan.js';
import { xetraTitle } from './import/run-titles.js';

export const PLANS_SHEET = 'https://main--dbg-com--moved-permanently.aem.page/import-plans.json';
const CASH = 'https://www.cashmarket.deutsche-boerse.com';
const DOWNLOADS = `${CASH}/cash-en/trading/Tradable-Instruments-Xetra/Downloads`;
const HOST = 'https://deutsche-boerse.goeslive.today';
const EUREX_HOST = 'https://eurex.goeslive.today';
const FEEDS = ['xetra-instruments'];
const MIN_EVERY = 15 * 60 * 1000;
const RETRY = 15 * 60 * 1000;
const RUNNING = 10 * 60 * 1000;
const UNITS = { m: 60 * 1000, h: 3600 * 1000, d: 86400 * 1000 };
const YES = ['yes', 'ja', 'x', 'true', '1', 'on'];

const key = (k) => k.toLowerCase().replace(/[\s_-]/g, '');

const everyOf = (text) => {
  const m = /^(\d+)\s*([mhd])$/i.exec(text || '');
  return m ? Number(m[1]) * UNITS[m[2].toLowerCase()] : null;
};

/** a source cell (order 161): 'drop', an https URL, or with a link the page linking the file */
function sourceOf(row) {
  const text = row.source || '';
  if (text.toLowerCase() === 'drop') {
    return row.link ? { error: 'a link needs a page URL as source, not drop' } : { source: { kind: 'drop' } };
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    return { error: 'source must be an https URL or drop' };
  }
  if (url.protocol !== 'https:') return { error: 'source must be an https URL or drop' };
  return { source: row.link ? { kind: 'link', url: url.href, link: row.link } : { kind: 'url', url: url.href } };
}

/**
 * a cap cell (order 190: sitemap, refresh): {} when empty, { [name]: n } or { [name]: 'all' },
 * else error
 */
function capOf(cell, name) {
  const text = String(cell || '').trim().toLowerCase();
  if (!text) return {};
  if (/^\d{1,4}$/.test(text)) return { [name]: Number(text) };
  if (['all', 'alle', 'yes', 'ja'].includes(text)) return { [name]: 'all' };
  return { error: `${name} must be empty, a number or all` };
}
const sitemapOf = (cell) => capOf(cell, 'sitemap');

/**
 * the minutes cell (order 203): the minutes of the hour the plan may start at ("4, 19, 34, 49"),
 * {} when empty, else error
 */
function minutesOf(cell) {
  const text = String(cell ?? '').trim();
  if (!text) return {};
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const minutes = parts.map(Number);
  if (!parts.every((x) => /^\d{1,2}$/.test(x)) || minutes.some((m) => m > 59)) {
    return { error: 'minutes must be minutes of the hour (0 to 59), like 4, 19, 34, 49' };
  }
  return { minutes: [...new Set(minutes)].sort((a, b) => a - b) };
}
const refreshOf = (cell) => capOf(cell, 'refresh');

/**
 * A row with a connector (order 161): { plan, number, connector, target, mapping, source, feed:
 * 'connector', every, everyMs, active, error }
 */
function connectorRow(row) {
  const { source: from, error: sourceError } = sourceOf(row);
  const everyMs = everyOf(row.every);
  let mapping = [];
  let error = null;
  try {
    mapping = parseMapping(row.columns);
  } catch (e) {
    error = e.message;
  }
  if (!row.plan) error = 'the plan needs a name';
  else if (!/^\d{1,6}$/.test(row.number || '')) error = 'the plan number must be 1 to 6 digits';
  else if (!connectorNames().includes(row.connector)) {
    error = `unknown connector "${row.connector}" (known: ${connectorNames().join(', ')})`;
  } else if (!targetNames().includes(row.target)) {
    error = `unknown target "${row.target}" (known: ${targetNames().join(', ')})`;
  } else if (sourceError) error = sourceError;
  else if (from.kind !== 'drop' && !everyMs) error = 'every must be minutes, hours or days, like 30m, 6h or 1d';
  else if (from.kind !== 'drop' && everyMs < MIN_EVERY) error = 'every must be at least 15m';
  else if (sitemapOf(row.sitemap).error) error = sitemapOf(row.sitemap).error;
  else if (refreshOf(row.refresh).error) error = refreshOf(row.refresh).error;
  else if (minutesOf(row.minutes).error) error = minutesOf(row.minutes).error;
  else if (parseNamePattern(row.pattern).error) error = parseNamePattern(row.pattern).error;
  return {
    plan: row.plan,
    number: /^\d{1,6}$/.test(row.number || '') ? Number(row.number) : null,
    connector: row.connector,
    target: row.target,
    mapping,
    source: from || null,
    // order 162: the sheet an Excel plan reads (else the first)
    sheet: row.sheet || null,
    // order 167: the pilot's cap per list (limit) and the most items one run takes (per run)
    ...(/^\d{1,4}$/.test(row.limit || '') ? { limit: Number(row.limit) } : {}),
    ...(/^\d{1,3}$/.test(row.perrun || '') ? { perRun: Number(row.perrun) } : {}),
    // order 190: the items only www's sitemaps list: off, a cap (the pilot) or all
    ...('sitemap' in sitemapOf(row.sitemap) ? { sitemap: sitemapOf(row.sitemap).sitemap } : {}),
    // order 190: the copies of the older page version get the IR sign-up teaser: off, a cap or all
    ...('refresh' in refreshOf(row.refresh) ? { refresh: refreshOf(row.refresh).refresh } : {}),
    // order 203: the minutes of the hour the plan starts at (the circulars never with plan 9600)
    ...(minutesOf(row.minutes).minutes ? { minutes: minutesOf(row.minutes).minutes } : {}),
    // order 209: the file-name pattern a dropped file without a plan number routes by
    ...(parseNamePattern(row.pattern).pattern
      ? { pattern: parseNamePattern(row.pattern).pattern } : {}),
    feed: 'connector',
    every: row.every || '',
    everyMs: from?.kind === 'drop' ? null : everyMs,
    active: YES.includes((row.active || '').toLowerCase()),
    error,
  };
}

/**
 * Rows of the sheet; empty rows are left out. A row with a feed (xetra-instruments): { plan,
 * feed, every, everyMs, active, error } as before; a row with a connector (order 161): see
 * connectorRow. A plan number used twice is an error on the later row.
 */
export function planRows(sheet) {
  const numbers = new Map();
  return (sheet?.data || [])
    .map((raw) => Object.fromEntries(Object.entries(raw).map(([k, v]) => [key(k), String(v ?? '').trim()])))
    .filter((row) => row.plan || row.feed || row.connector)
    .map((row) => {
      if (row.connector) {
        const plan = connectorRow(row);
        if (!plan.error && numbers.has(plan.number)) {
          plan.error = `plan number ${plan.number} is already used by "${numbers.get(plan.number)}"`;
        } else if (plan.number !== null && !numbers.has(plan.number)) {
          numbers.set(plan.number, plan.plan);
        }
        return plan;
      }
      const everyMs = everyOf(row.every);
      let error = null;
      if (!row.plan) error = 'the plan needs a name';
      else if (!FEEDS.includes(row.feed)) error = `unknown feed "${row.feed}" (known: ${FEEDS.join(', ')})`;
      else if (!everyMs) error = 'every must be minutes, hours or days, like 30m, 6h or 1d';
      else if (everyMs < MIN_EVERY) error = 'every must be at least 15m';
      return {
        plan: row.plan,
        feed: row.feed,
        every: row.every,
        everyMs,
        active: YES.includes((row.active || '').toLowerCase()),
        error,
      };
    });
}

/** The current CSV link of the Downloads page, absolute; null when the page has none. */
export function xetraLink(html) {
  const m = /\/resource\/blob\/\d+\/[0-9a-f]+\/data\/t7-xetr-allTradableInstruments\.csv/.exec(String(html));
  return m ? `${CASH}${m[0]}` : null;
}

const XETRA_TYPES = {
  CS: 'Share', ETF: 'ETF', ETN: 'ETN', ETC: 'ETC',
};
// as in tools/instruments/build.py, which built the search database
const ETF_ISSUERS = ['iShares', 'Xtrackers', 'Amundi', 'Vanguard', 'SPDR', 'Invesco', 'VanEck', 'WisdomTree',
  'UBS', 'HSBC', 'Franklin', 'JPMorgan', 'Lyxor', 'L&G', 'Global X', 'BNP Paribas', 'Deka', 'Fidelity', 'Ossiam'];
const NEEDED = ['Instrument Status', 'Instrument', 'ISIN', 'WKN', 'Mnemonic', 'Instrument Type',
  'Settlement Currency', 'Product Assignment Group Description'];

function etfIssuer(name) {
  const first = (name.split(/\s+/)[0] || '').toLowerCase();
  if (!first) return null;
  const hit = ETF_ISSUERS.find((i) => {
    const issuer = i.toLowerCase();
    return issuer.startsWith(first) || first.startsWith(issuer);
  });
  return hit || null;
}

/** Active instruments of the Xetra list: { date (YYYY-MM-DD), rows } mapped like the build. */
export function parseXetra(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const dated = /^Date Last Update:;(\d{2})\.(\d{2})\.(\d{4})/.exec(lines[1] || '');
  const head = (lines[2] || '').split(';');
  const col = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
  const missing = NEEDED.filter((h) => col[h] === undefined);
  if (!dated || missing.length) {
    throw new ApiError(502, 'bad-source', `the Xetra list has not the expected columns; missing: ${missing.join(', ') || 'date'}`);
  }
  const rows = lines.slice(3)
    .map((line) => line.split(';'))
    .filter((r) => r.length >= head.length && r[col['Instrument Status']] === 'Active')
    .map((r) => {
      const name = r[col.Instrument].trim();
      const type = XETRA_TYPES[r[col['Instrument Type']]] || r[col['Instrument Type']] || 'Other';
      const wkn = r[col.WKN].trim();
      return {
        isin: r[col.ISIN].trim(),
        wkn: wkn.startsWith('000') && wkn.length === 9 ? wkn.slice(3) : wkn,
        symbol: r[col.Mnemonic].trim(),
        name,
        type,
        issuer: ['ETF', 'ETN', 'ETC'].includes(type) ? etfIssuer(name) : null,
        underlying: null,
        currency: r[col['Settlement Currency']].trim() || 'EUR',
        venue: 'Xetra',
        maturity: null,
        strike: null,
        segment: r[col['Product Assignment Group Description']].trim(),
        testData: false,
      };
    });
  return { date: `${dated[3]}-${dated[2]}-${dated[1]}`, rows };
}

const COMPARE = ['wkn', 'symbol', 'name', 'type', 'issuer', 'currency', 'segment'];
const lineKey = (r) => `${r.isin} ${r.symbol || ''}`;
const same = (a, b) => COMPARE.every((c) => (a[c] || null) === (b[c] || null));

async function source(url) {
  const resp = await outbound(url, { headers: { accept: 'text/html,text/csv,*/*' } });
  if (!resp.ok) throw new ApiError(502, 'source', `${url} answered ${resp.status}`);
  return resp.text();
}

/** One run of the Xetra list; throws an ApiError when the source or the file is not usable. */
async function runXetra(env, step) {
  const link = xetraLink(await source(DOWNLOADS));
  if (!link) throw new ApiError(502, 'source', 'the Downloads page links no Xetra list');
  const text = await source(link);
  step('source', { bytes: text.length });
  const { date, rows } = parseXetra(text);
  step('parse', { rows: rows.length });
  const db = env.INSTRUMENTS;
  const { results: existing } = await db.prepare(`SELECT id, isin, wkn, symbol, name, type, issuer, underlying, currency,
    venue, maturity, segment FROM instruments WHERE venue = 'Xetra' AND synthetic = 0`).bind().all(); // real rows only
  const known = new Map();
  const doubled = [];
  existing.forEach((r) => {
    if (known.has(lineKey(r))) doubled.push(r);
    else known.set(lineKey(r), r);
  });
  const listed = new Set(rows.map(lineKey));
  const added = rows.filter((r) => !known.has(lineKey(r)));
  const changed = rows.filter((r) => known.has(lineKey(r)) && !same(known.get(lineKey(r)), r));
  const delisted = existing.filter((r) => !listed.has(lineKey(r)));
  const removed = [...delisted, ...doubled];
  const limit = Math.max(50, Math.ceil(existing.length / 10));
  step('compare', { added: added.length, changed: changed.length, removed: removed.length });
  const summary = {
    fileDate: date,
    checked: rows.length,
    added: added.length,
    changed: changed.length,
    removed: removed.length,
  };
  if (changed.length + removed.length > limit) {
    throw new ApiError(502, 'refused', `the file would remove or change ${changed.length + removed.length} of `
      + `${existing.length} Xetra instruments (at most ${limit} per run); nothing was written`);
  }
  // in a few D1 batches, as the instrument import (a run may change hundreds of rows; Cloudflare
  // allows 1,000 D1 queries per invocation, a batch counting once)
  await writeAll(db, {
    inserts: added,
    updates: changed.map((row) => [known.get(lineKey(row)), row]),
    removes: removed,
  });
  if (added.length + changed.length + removed.length) await searchChanged(env);
  step('store');
  const probe = added[0] || changed[0] || rows[0];
  const lines = async (isin) => (await searchInstruments(
    new URL(`${HOST}/api/instruments/search?q=${isin}`),
    env,
  )).body.items.map(lineKey);
  const found = (await lines(probe.isin)).includes(lineKey(probe));
  const [out] = delisted;
  const gone = out ? !(await lines(out.isin)).includes(lineKey(out)) : true;
  // every new and changed row in the full-text index with its new name (one batch)
  const checked = [...added, ...changed];
  const inIndex = checked.length ? await indexed(db, checked) : 0;
  const ok = found && gone && inIndex === checked.length;
  step('verify', { found, removedGone: gone, indexed: inIndex });
  return {
    ok,
    summary,
    path: `/dbg-de/produktsuche?q=${probe.isin}`,
    // a German sentence, German counts (import/run-titles.js, order 168c)
    title: xetraTitle(date, {
      checked: rows.length, added: added.length, changed: changed.length, removed: removed.length,
    }),
  };
}

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/131.0 Safari/537.36';

/**
 * a source file's bytes (order 161): www gets a browser's user agent; a 403 or 429 stops the run
 * (no retry until the plan's next run), as any other error answer
 */
async function fetchBytes(url, fetcher) {
  const www = /^https:\/\/www\./.test(url);
  const resp = await fetcher(url, { headers: { accept: '*/*', ...(www ? { 'user-agent': BROWSER_UA } : {}) } });
  if (resp.status === 403 || resp.status === 429) {
    throw new ApiError(502, 'source-refused', `${new URL(url).host} answered ${resp.status}: stopped, tried again at the plan's next run`);
  }
  if (!resp.ok) throw new ApiError(502, 'source', `${url} answered ${resp.status}`);
  return new Uint8Array(await resp.arrayBuffer());
}

/**
 * the link on a page whose path ends with `end` (order 161), absolute; null when none. Order 210:
 * of several, the newest file of www (the highest /resource/blob/<id>/: www gives every new file
 * a new id, as the FWB notices list does for each suspension's Sus_Announcement.pdf); links
 * without a blob id: the first
 */
export function linkOn(html, pageUrl, end) {
  const want = String(end || '').toLowerCase();
  const hrefs = [...String(html).matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
    .filter((h) => h.split(/[?#]/)[0].toLowerCase().endsWith(want));
  if (!hrefs.length) return null;
  const id = (h) => Number((/\/resource\/blob\/(\d+)\//.exec(h) || [])[1]) || 0;
  const newest = hrefs.reduce((best, h) => (id(h) > id(best) ? h : best), hrefs[0]);
  return new URL(newest, pageUrl).href;
}

const baseName = (url) => decodeURIComponent(new URL(url).pathname.split('/').pop() || 'file');

/** the mapping of the files' records, then the target's writing */
async function writeTarget(env, step, { plan, files, fetcher }) {
  const target = TARGETS[plan.target];
  const tables = files.filter((f) => f.records || Number.isInteger(f.count));
  let rows = [];
  let count;
  if (target.countsOnly) {
    // order 202: a target that only counts (noop) gets the count; the mapping's columns are checked
    tables.forEach((f) => {
      const missing = plan.mapping.find((m) => !f.header.includes(m.from));
      if (missing) throw new ApiError(400, 'refused', `${f.name} has no column ${missing.from}`);
    });
    count = tables.reduce((n, f) => n + (f.records ? f.records.length : f.count), 0);
  } else {
    rows = tables.flatMap((f) => (plan.mapping.length
      ? applyMapping(f, plan.mapping, { required: target.required }) : f.records));
    count = rows.length;
  }
  step('map', { rows: count });
  const before = step.list.length;
  const result = await target.write(env, {
    rows, count, files, plan, step, fetcher,
  });
  // a target without steps of its own (noop) gets one for its writing
  if (step.list.length === before) step('write');
  return result;
}

/**
 * One run of a connector plan (order 161): the source (a URL, the file a page links, or the
 * dropped file), the connector's reading, the mapping, then the target's writing.
 */
/** order 210: between the page and the file it links, as the www plans space their reads */
export const LINK_GAP_MS = 2500;
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function runConnectorPlan(env, step, {
  plan, file = null, fetcher = outbound, sleep = pause,
}) {
  let input = file;
  const connector = CONNECTORS[plan.connector];
  // order 167: a connector that reads its source itself (www-announcements: the IR lists)
  if (connector?.selfSourced) {
    const { files } = await connector.read(null, plan, { env, fetcher });
    step('source', {
      lists: files.length,
      items: files.reduce((n, f) => n + f.records.length, 0),
      // order 184: per list what was read, what www states and whether the read was cut
      ...(files.some((f) => f.source) ? {
        read: files.map((f) => ({
          list: `${f.source} ${f.lang}`, items: f.records.length, total: f.total ?? null, partial: Boolean(f.partial),
        })),
      } : {}),
    });
    return writeTarget(env, step, { plan, files, fetcher });
  }
  if (!input) {
    if (plan.source.kind === 'drop') throw new ApiError(400, 'refused', 'this plan reads only a dropped file');
    let { url } = plan.source;
    if (plan.source.kind === 'link') {
      const page = new TextDecoder().decode(await fetchBytes(url, fetcher));
      url = linkOn(page, plan.source.url, plan.source.link);
      if (!url) throw new ApiError(502, 'source', `${plan.source.url} links no file ending in ${plan.source.link}`);
      await sleep(LINK_GAP_MS);
    }
    input = { name: baseName(url), bytes: await fetchBytes(url, fetcher), url };
  }
  // order 202: a dropped file is stored in R2 and read from there (import/sources.js)
  const stored = input.source || bytesSource(input.name, input.bytes);
  step('source', {
    file: input.name,
    bytes: stored.size,
    // order 210: the link a page gave
    ...(input.url && plan.source?.kind === 'link' ? { url: input.url } : {}),
    ...(input.parts ? { parts: input.parts } : {}),
    // the stored drop (its key) and how long storing it took while it came in
    ...(input.key ? { key: input.key } : {}),
    ...(Number.isFinite(input.storeMs) ? { storeMs: input.storeMs } : {}),
  });
  const keep = !TARGETS[plan.target]?.countsOnly;
  const read = { name: input.name, source: stored, keep };
  const { files } = await runConnector(plan.connector, read, plan);
  // order 210: where each file came from (the link a page gave), for a target that keeps it
  if (input.url) files.forEach((f) => { if (!f.url) f.url = input.url; });
  const tables = files.filter((f) => f.records || Number.isInteger(f.count));
  step('read', {
    files: files.length,
    records: tables.reduce((n, f) => n + (f.records ? f.records.length : f.count), 0),
    encoding: tables[0]?.encoding || null,
    delimiter: tables[0]?.delimiter || null,
  });
  return writeTarget(env, step, { plan, files, fetcher });
}

const RUNNERS = { 'xetra-instruments': runXetra, connector: runConnectorPlan };

/**
 * Runs one plan and records it; returns the result (ok false with error when it failed).
 * claimId: the plan_runs row runPlans claimed for it; file: a dropped file (order 161).
 */
export async function runPlan(env, plan, by = 'import plan', now = new Date(), {
  claimId = null, file = null, fetcher = outbound, sleep = undefined,
} = {}) {
  const started = Date.now();
  const at = now.toISOString();
  const list = [];
  let mark = started;
  const step = (name, extra = {}) => {
    const t = Date.now();
    list.push({ step: name, ms: t - mark, ...extra });
    mark = t;
  };
  step.list = list;
  let id = claimId;
  if (!id) {
    const { meta } = await env.IMPORTS.prepare('INSERT INTO plan_runs (plan, feed, at) VALUES (?, ?, ?)')
      .bind(plan.plan, plan.feed, at).run();
    id = meta?.last_row_id;
  }
  let result;
  try {
    result = await RUNNERS[plan.feed](env, step, {
      file, fetcher, plan, ...(sleep ? { sleep } : {}),
    });
  } catch (e) {
    if (!(e instanceof ApiError)) {
      // eslint-disable-next-line no-console
      console.error('plan', plan.plan, e);
    }
    result = {
      ok: false,
      error: e instanceof ApiError ? e.message : 'internal error',
      // order 161: the drop answers with the refusal's status (400 refused, 501 not built, 502)
      code: e instanceof ApiError ? e.code : 'internal',
      status: e instanceof ApiError ? e.status : 500,
      path: null,
      title: `${plan.plan}: fehlgeschlagen`,
    };
  }
  const totalMs = Date.now() - started;
  // order 209: a page of dbg-eurex (the circulars, the trading volumes) on the Eurex host
  const url = result.path ? `${result.path.startsWith('/ex-') ? EUREX_HOST : HOST}${result.path}` : null;
  const summary = JSON.stringify(result.summary ?? null);
  const record = [result.ok ? 1 : 0, totalMs, summary, result.error ?? null];
  const update = id
    ? env.IMPORTS.prepare('UPDATE plan_runs SET ok = ?, ms = ?, summary = ?, error = ? WHERE id = ?').bind(...record, id)
    : env.IMPORTS.prepare('UPDATE plan_runs SET ok = ?, ms = ?, summary = ?, error = ? WHERE plan = ? AND at = ?')
      .bind(...record, plan.plan, at);
  // the import list (the monitor's runs): not for the test plans (target noop)
  if (plan.target === 'noop') await update.run();
  else {
    const feed = plan.feed === 'connector' ? `plan-${plan.number}` : 'xetra';
    const run = [feed, result.path, url, result.title, result.ok ? 1 : 0, JSON.stringify(list),
      totalMs, at, by];
    await env.IMPORTS.batch([update, env.IMPORTS.prepare(`INSERT INTO runs (feed, path, url, title, ok, steps,
      total_ms, at, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...run)]);
  }
  return {
    ...result,
    plan: plan.plan,
    feed: plan.feed,
    ...(plan.feed === 'connector' ? { number: plan.number, connector: plan.connector, target: plan.target } : {}),
    url,
    steps: list,
    totalMs,
    at,
    by,
  };
}

async function readSheet(fetcher = outbound) {
  // the sheet answers up to 1,000 rows by default (300+ plans fit)
  const resp = await fetcher(PLANS_SHEET, {
    headers: { 'cache-control': 'no-cache' },
    cf: { cacheTtlByStatus: { '200-299': 0, '300-599': 0 }, cacheEverything: true },
  });
  if (resp.status === 404) return [];
  if (!resp.ok) throw new Error(`the plans sheet answered ${resp.status}`);
  return planRows(await resp.json());
}

async function lastRuns(env) {
  const { results } = await env.IMPORTS.prepare(`SELECT plan, at, ok, ms, summary, error FROM plan_runs
    WHERE id IN (SELECT MAX(id) FROM plan_runs GROUP BY plan)`).bind().all();
  return new Map(results.map((r) => [r.plan, r]));
}

/** When the plan runs next (ISO), from its last run; null when it never ran or reads drops. */
function nextAt(plan, last) {
  if (!last || !plan.everyMs) return null;
  const wait = last.ok === 0 ? Math.min(plan.everyMs, RETRY) : plan.everyMs;
  return new Date(Date.parse(last.at) + wait).toISOString();
}

/**
 * a plan with minutes (order 203) is due in one of its minutes of the hour, when its last run is
 * at least (its interval minus 5 minutes) ago: a run that started a minute late does not skip the
 * next one, and one minute never runs it twice
 */
function onMinute(plan, last, now) {
  if (!plan.minutes.includes(new Date(now).getUTCMinutes())) return false;
  if (!last) return true;
  const wait = last.ok === 0 ? Math.min(plan.everyMs, RETRY) : plan.everyMs;
  return now - Date.parse(last.at) >= wait - 5 * 60000;
}

function state(plan, last, now) {
  if (plan.error) return 'invalid';
  if (!plan.active) return 'inactive';
  if (last && last.ok === null && Date.parse(last.at) + RUNNING > now) return 'running';
  if (plan.source?.kind === 'drop') return 'drop';
  if (plan.minutes?.length) return onMinute(plan, last, now) ? 'due' : 'waiting';
  const next = nextAt(plan, last);
  return !next || Date.parse(next) <= now ? 'due' : 'waiting';
}

/**
 * The runner's bounds per cron minute (order 161): at most perMinute plans (env
 * PLANS_PER_MINUTE) and no new plan after budgetMs. 25 plans of a small file each is about 26
 * fetches and 28 D1 calls; plans that do not fit stay due and come first in the next minute.
 */
export const RUNNER = { perMinute: 25, budgetMs: 40000 };

/**
 * which due plans run this minute: { run, due, waiting, longestDueMs }; the longest due first
 * (a plan that never ran counts as due now), ties by plan number, then by sheet order
 */
export function pickPlans(plans, last, now, { perMinute = RUNNER.perMinute } = {}) {
  const due = plans.map((plan, i) => ({ plan, i, l: last.get(plan.plan) }))
    .filter(({ plan, l }) => state(plan, l, now) === 'due')
    .map((x) => ({ ...x, dueAt: x.l ? Date.parse(nextAt(x.plan, x.l)) : now }))
    .sort((a, b) => a.dueAt - b.dueAt || (a.plan.number ?? 1e9) - (b.plan.number ?? 1e9)
      || a.i - b.i);
  return {
    run: due.slice(0, perMinute).map((x) => x.plan),
    due: due.length,
    waiting: Math.max(0, due.length - perMinute),
    longestDueMs: due.reduce((m, x) => Math.max(m, now - x.dueAt), 0),
  };
}

/** a D1 binding that counts its calls (each call or batch is one subrequest) */
function counting(db, tally) {
  const wrap = (st) => ({
    bind: (...a) => wrap(st.bind(...a)),
    all: (...a) => { tally.d1 += 1; return st.all(...a); },
    first: (...a) => { tally.d1 += 1; return st.first(...a); },
    run: (...a) => { tally.d1 += 1; return st.run(...a); },
    raw: (...a) => { tally.d1 += 1; return st.raw(...a); },
    statement: st,
  });
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: (list) => { tally.d1 += 1; return db.batch(list.map((s) => s.statement || s)); },
    exec: (sql) => { tally.d1 += 1; return db.exec(sql); },
  };
}

const RUNNER_TABLES = [
  'CREATE INDEX IF NOT EXISTS plan_runs_plan_id ON plan_runs (plan, id)',
  // the first version's table (a few minutes on 3 Dec 2026), replaced by plan_minutes
  'DROP TABLE IF EXISTS plan_runner',
  `CREATE TABLE IF NOT EXISTS plan_minutes (at TEXT NOT NULL, plans INTEGER, active INTEGER, invalid INTEGER,
    ran INTEGER, due INTEGER, waiting INTEGER, ms INTEGER, subrequests INTEGER, longest_due_ms INTEGER)`,
];
const runnerReady = new WeakSet();

/**
 * One cron run (order 161: for 300+ plans): the due plans that fit this minute (pickPlans),
 * claimed in one batch so an overlapping minute does not run them again, then one after the
 * other until the time budget is used; unstarted claims are released. The minute's figures go
 * to plan_minutes (kept a day), /api/import/plans and, in counts only, /api/status.
 */
export async function runPlans(env, now = new Date()) {
  if (!env.IMPORTS) return [];
  const started = Date.now();
  const tally = { d1: 0, fetches: 0 };
  const fetcher = (...a) => { tally.fetches += 1; return outbound(...a); };
  const db = counting(env.IMPORTS, tally);
  // the instrument database too: the Eurex plan writes there (order 161)
  const instruments = env.INSTRUMENTS ? { INSTRUMENTS: counting(env.INSTRUMENTS, tally) } : {};
  const run = { ...env, IMPORTS: db, ...instruments };
  if (!runnerReady.has(env.IMPORTS)) {
    await db.batch(RUNNER_TABLES.map((sql) => db.prepare(sql)));
    runnerReady.add(env.IMPORTS);
  }
  const plans = await readSheet(fetcher);
  const last = await lastRuns(run);
  const perMinute = Number(env.PLANS_PER_MINUTE) || RUNNER.perMinute;
  const pick = pickPlans(plans, last, now.getTime(), { perMinute });
  const at = now.toISOString();
  const claims = pick.run.length ? await db.batch(pick.run.map((p) => db.prepare(
    'INSERT INTO plan_runs (plan, feed, at) VALUES (?, ?, ?)',
  ).bind(p.plan, p.feed, at))) : [];
  const done = [];
  const unstarted = [];
  const budget = Number(env.PLANS_BUDGET_MS) || RUNNER.budgetMs;
  await pick.run.reduce((prev, plan, i) => prev.then(async () => {
    const claimId = claims[i]?.meta?.last_row_id || null;
    if (Date.now() - started > budget) {
      unstarted.push(claimId);
      return;
    }
    done.push(await runPlan(run, plan, 'import plan', now, { claimId, fetcher }));
  }), Promise.resolve());
  const ms = Date.now() - started;
  const writes = [
    ...unstarted.filter(Boolean).map((id) => db.prepare('DELETE FROM plan_runs WHERE id = ? AND ok IS NULL').bind(id)),
    db.prepare(`INSERT INTO plan_minutes (at, plans, active, invalid, ran, due, waiting, ms, subrequests,
      longest_due_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      at,
      plans.length,
      plans.filter((p) => p.active && !p.error).length,
      plans.filter((p) => p.error).length,
      done.length,
      pick.due,
      pick.due - done.length,
      ms,
      tally.d1 + tally.fetches + 1,
      pick.longestDueMs,
    ),
    db.prepare('DELETE FROM plan_minutes WHERE at < ?').bind(new Date(now.getTime() - 86400000).toISOString()),
  ];
  await db.batch(writes);
  return done;
}

async function runnerMinutes(env) {
  if (!env.IMPORTS) return [];
  try {
    const { results } = await env.IMPORTS.prepare(`SELECT at, plans, active, invalid, ran, due, waiting, ms,
      subrequests, longest_due_ms FROM plan_minutes ORDER BY at DESC LIMIT 10`).bind().all();
    return (results || []).map((r) => ({
      at: r.at,
      plans: r.plans,
      active: r.active,
      invalid: r.invalid,
      ran: r.ran,
      due: r.due,
      waiting: r.waiting,
      ms: r.ms,
      subrequests: r.subrequests,
      longestDueMs: r.longest_due_ms,
    }));
  } catch {
    return [];
  }
}

/**
 * the public part (order 161, in GET /api/status): the registered connectors and targets and the
 * runner's last minutes, in counts only (no plan names, sources or errors)
 */
export async function importPlansStatus(env) {
  const announcements = await announcementStatus(env);
  const circulars = await circularStatus(env);
  return {
    connectors: connectorNames().map((name) => ({ name, ready: Boolean(CONNECTORS[name].ready) })),
    targets: targetNames(),
    minutes: await runnerMinutes(env),
    // order 167: the IR announcement plan's last run, in counts (and www's answer when it refused)
    ...(announcements ? { announcements } : {}),
    // order 203: the Eurex circulars plan's last run, in counts
    ...(circulars ? { circulars } : {}),
    // order 203b: whether the Worker has each site's publish key (yes or no, never the key)
    publishKeys: { 'dbg-com': Boolean(env.ADMIN_API_KEY), 'dbg-eurex': Boolean(env.ADMIN_API_KEY_EUREX) },
  };
}

/** GET /api/import/plans: every row of the sheet with its state and last run, and the runner. */
export async function planList(env, now = new Date()) {
  const plans = await readSheet();
  const last = await lastRuns(env);
  const items = plans.map((p) => {
    const l = last.get(p.plan);
    return {
      plan: p.plan,
      feed: p.feed,
      ...(p.feed === 'connector' ? {
        number: p.number,
        connector: p.connector,
        target: p.target,
        source: p.source,
        mapping: p.mapping,
        // order 209: the file-name pattern a drop routes by
        ...(p.pattern ? { pattern: p.pattern } : {}),
      } : {}),
      every: p.every,
      active: p.active,
      error: p.error,
      state: state(p, l, now.getTime()),
      nextAt: p.error || !p.active ? null : nextAt(p, l),
      lastRun: l ? {
        at: l.at,
        ok: l.ok === null ? null : l.ok === 1,
        ms: l.ms,
        summary: l.summary ? JSON.parse(l.summary) : null,
        error: l.error,
      } : null,
    };
  });
  return { sheet: PLANS_SHEET, items, runner: await runnerMinutes(env) };
}

/**
 * The plan a dropped file names (order 161; order 202: checked before anything is stored): the
 * plan number in the file's name (HHMMSS_<plan>_<name>.<ext>) names a connector plan of the sheet
 * whose connector reads this kind of file (and, for one that reads a file whole, this size). Since
 * order 209 a name without a plan number routes by the plans' file-name patterns (column pattern):
 * exactly one must match (two are refused as ambiguous); number routing comes first and wins. A
 * name off both rules, a number no connector plan has, or a file the connector does not read is
 * refused (400). { plan, parts }
 */
export async function planForFile(name, size = null) {
  const numbered = fileNameParts(name);
  const plans = await readSheet();
  let parts = numbered;
  let plan = null;
  if (numbered) {
    plan = plans.find((p) => p.feed === 'connector' && p.number === numbered.number);
    if (!plan) throw new ApiError(400, 'unknown-plan', `${name}: no plan has the number ${numbered.number} (the DA sheet /import-plans)`);
  } else {
    const routed = patternRoute(plans.filter((p) => p.feed === 'connector'), name);
    if (routed?.ambiguous) {
      const which = routed.matches.map((p) => `${p.number} (${p.plan}: ${p.pattern})`).join(' and ');
      throw new ApiError(400, 'ambiguous-file-name', `${name}: the file name matches the patterns of more than one plan: ${which}`);
    }
    if (!routed) {
      const known = plans.filter((p) => p.pattern && !p.error).map((p) => p.pattern);
      throw new ApiError(400, 'bad-file-name', `${name}: the file name must follow `
        + `HHMMSS_<plan number>_<name>.<ext>, like 072122_367_iproduct.csv${known.length ? `, or a plan's file-name pattern (${known.join(', ')})` : ''}`);
    }
    ({ plan, parts } = routed);
  }
  if (plan.error) throw new ApiError(400, 'bad-plan', `plan ${parts.number} (${plan.plan}): ${plan.error}`);
  const accepts = CONNECTORS[plan.connector]?.accepts || [];
  if (accepts.length && !accepts.some((e) => name.toLowerCase().endsWith(e))) {
    throw new ApiError(400, 'refused', `${name}: the connector ${plan.connector} of plan ${parts.number} reads ${accepts.join(', ')} files`);
  }
  const whole = size === null ? null : wholeReadRefusal(plan.connector, size);
  if (whole) throw new ApiError(413, 'too-large', `${name}: ${whole}`);
  // order 209: a connector that reads the file whole by itself states its largest file
  const max = CONNECTORS[plan.connector]?.maxBytes;
  if (size !== null && max && size > max) {
    throw new ApiError(413, 'too-large', `${name}: the connector ${plan.connector} reads files up to ${max} bytes, this one has ${size}`);
  }
  return { plan, parts };
}

/**
 * POST /api/import/drop (order 161): the plan number in the file's name names the plan; its
 * connector reads the file, the mapping and the target follow, as a plan run with the same steps.
 * The file is { name, bytes } in memory, or (order 202) a stored drop: { name, source (R2), key,
 * parts }. Refused (400) as planForFile.
 */
export async function dropFile(env, name, file, by, now = new Date(), { plan: known = null } = {}) {
  const { plan, parts } = known || await planForFile(name);
  const input = file instanceof Uint8Array ? { name, bytes: file } : { name, ...file };
  const result = await runPlan(env, plan, by, now, { file: input });
  return { ...result, file: parts };
}

/** POST /api/import/plans/run?plan=: run one plan of the sheet now (also when inactive). */
export async function runPlanNow(env, name, by) {
  const plan = (await readSheet()).find((p) => p.plan === name);
  if (!plan) throw new ApiError(404, 'not-found', `no plan "${name}" in the sheet`);
  if (plan.error) throw new ApiError(400, 'bad-plan', plan.error);
  return runPlan(env, plan, by);
}
