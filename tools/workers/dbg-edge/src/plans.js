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
import { connectorNames } from './import/connectors.js';
import { targetNames } from './import/plan-targets.js';
import { parseMapping } from './import/mapping.js';

export const PLANS_SHEET = 'https://main--dbg-com--moved-permanently.aem.page/import-plans.json';
const CASH = 'https://www.cashmarket.deutsche-boerse.com';
const DOWNLOADS = `${CASH}/cash-en/trading/Tradable-Instruments-Xetra/Downloads`;
const HOST = 'https://deutsche-boerse.goeslive.today';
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
  return {
    plan: row.plan,
    number: /^\d{1,6}$/.test(row.number || '') ? Number(row.number) : null,
    connector: row.connector,
    target: row.target,
    mapping,
    source: from || null,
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
  const fmt = new Intl.NumberFormat('de-DE');
  return {
    ok,
    summary,
    path: `/dbg-de/produktsuche?q=${probe.isin}`,
    title: `Xetra-Instrumentliste vom ${date.split('-').reverse().join('.')}: ${fmt.format(rows.length)} geprüft, `
      + `${added.length} neu, ${changed.length} geändert, ${removed.length} entfernt`,
  };
}

const RUNNERS = { 'xetra-instruments': runXetra };

/** Runs one plan and records it; returns the result (ok false with error when it failed). */
export async function runPlan(env, plan, by = 'import plan', now = new Date()) {
  const started = Date.now();
  const at = now.toISOString();
  const steps = [];
  let mark = started;
  const step = (name, extra = {}) => {
    const t = Date.now();
    steps.push({ step: name, ms: t - mark, ...extra });
    mark = t;
  };
  const { meta } = await env.IMPORTS.prepare('INSERT INTO plan_runs (plan, feed, at) VALUES (?, ?, ?)')
    .bind(plan.plan, plan.feed, at).run();
  const id = meta?.last_row_id;
  let result;
  try {
    result = await RUNNERS[plan.feed](env, step);
  } catch (e) {
    if (!(e instanceof ApiError)) {
      // eslint-disable-next-line no-console
      console.error('plan', plan.plan, e);
    }
    result = {
      ok: false, error: e instanceof ApiError ? e.message : 'internal error', path: null, title: `${plan.plan}: fehlgeschlagen`,
    };
  }
  const totalMs = Date.now() - started;
  const url = result.path ? `${HOST}${result.path}` : null;
  const summary = JSON.stringify(result.summary ?? null);
  const record = [result.ok ? 1 : 0, totalMs, summary, result.error ?? null];
  await (id
    ? env.IMPORTS.prepare('UPDATE plan_runs SET ok = ?, ms = ?, summary = ?, error = ? WHERE id = ?').bind(...record, id)
    : env.IMPORTS.prepare('UPDATE plan_runs SET ok = ?, ms = ?, summary = ?, error = ? WHERE plan = ? AND at = ?')
      .bind(...record, plan.plan, at)).run();
  const run = ['xetra', result.path, url, result.title, result.ok ? 1 : 0, JSON.stringify(steps), totalMs, at, by];
  await env.IMPORTS.prepare(`INSERT INTO runs (feed, path, url, title, ok, steps, total_ms, at, by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...run).run();
  return {
    ...result, plan: plan.plan, feed: plan.feed, url, steps, totalMs, at, by,
  };
}

async function readSheet() {
  const resp = await outbound(PLANS_SHEET, {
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

/** When the plan runs next (ISO), from its last run; null when it never ran. */
function nextAt(plan, last) {
  if (!last) return null;
  const wait = last.ok === 0 ? Math.min(plan.everyMs, RETRY) : plan.everyMs;
  return new Date(Date.parse(last.at) + wait).toISOString();
}

function state(plan, last, now) {
  if (plan.error) return 'invalid';
  if (!plan.active) return 'inactive';
  if (last && last.ok === null && Date.parse(last.at) + RUNNING > now) return 'running';
  const next = nextAt(plan, last);
  return !next || Date.parse(next) <= now ? 'due' : 'waiting';
}

/** One cron run: every active plan that is due, one after the other. */
export async function runPlans(env, now = new Date()) {
  if (!env.IMPORTS || !env.INSTRUMENTS) return [];
  const plans = await readSheet();
  const last = await lastRuns(env);
  const due = plans.filter((p) => state(p, last.get(p.plan), now.getTime()) === 'due');
  const done = [];
  await due.reduce((prev, plan) => prev.then(async () => {
    done.push(await runPlan(env, plan, 'import plan', now));
  }), Promise.resolve());
  return done;
}

/** GET /api/import/plans: every row of the sheet with its state and last run. */
export async function planList(env, now = new Date()) {
  const plans = await readSheet();
  const last = await lastRuns(env);
  const items = plans.map((p) => {
    const l = last.get(p.plan);
    return {
      plan: p.plan,
      feed: p.feed,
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
  return { sheet: PLANS_SHEET, items };
}

/** POST /api/import/plans/run?plan=: run one plan of the sheet now (also when inactive). */
export async function runPlanNow(env, name, by) {
  const plan = (await readSheet()).find((p) => p.plan === name);
  if (!plan) throw new ApiError(404, 'not-found', `no plan "${name}" in the sheet`);
  if (plan.error) throw new ApiError(400, 'bad-plan', plan.error);
  return runPlan(env, plan, by);
}
