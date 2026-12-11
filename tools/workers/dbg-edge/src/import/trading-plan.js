/**
 * The Eurex print-report plan (order 209): host reports "Trading Quantities" dropped as
 * sr<YYYYMMDD>.txt (routed by the plan's file-name pattern, plans.js planForFile).
 *
 * Connector eurex-trading-report: the sectioned print-report parser (print-report.js) with the
 * Eurex configuration and its checks (trading-report.js); the business date comes from the file
 * name through the plan's pattern and must be the title's. The file is read whole (at most
 * MAX_BYTES); a refused file is refused before anything is written.
 *
 * Target eurex-trading-volumes: what the pages need, not every row: D1 trading_reports (one row per
 * business date: the summary for the pages) and trading_report_futures (per date and product the
 * contract months with a figure, for the futures-prices source rule), written in batches; the
 * newest KEEP_DAYS business dates are kept. Then the business date's page in en and de and both
 * overviews (trading-pages.js) are stored in D1 docs (feed trading-volumes), served by dbg-eurex's
 * overlay, previewed and published with dbg-eurex's own key, as the circulars plan does; a path
 * dbg-eurex already answers with a page of its own is left alone (exists). The overview shows the
 * newest business date stored: an older report adds its own pages and its date to the list, never
 * replaces the newest; the same date again replaces that day. Tests: test/trading-plan.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { outbound } from '../outbound.js';
import { registerConnector } from './connectors.js';
import { registerTarget } from './plan-targets.js';
import { bytesSource } from './sources.js';
import { matchNamePattern } from './file-name.js';
import { parseTradingReport, tradingSummary, futuresByProduct } from './trading-report.js';
import {
  TRADING_PATHS, tradingDayPage, tradingOverviewPage,
} from './trading-pages.js';
import { publishPage, canPublish } from './publish.js';

/** the largest report read (the real ones have a few MB) */
export const MAX_BYTES = 20 * 1024 * 1024;
/** how many business dates are kept */
export const KEEP_DAYS = 60;
const FEED = 'trading-volumes';
const PREVIEW = 'https://main--dbg-eurex--moved-permanently.aem.page';

const refuse = (message) => new ApiError(400, 'refused', message);

export const TRADING_TABLES = [
  `CREATE TABLE IF NOT EXISTS trading_reports (date TEXT PRIMARY KEY, file TEXT NOT NULL, at TEXT NOT NULL,
    time TEXT, testdata INTEGER NOT NULL DEFAULT 0, summary TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS trading_report_futures (date TEXT NOT NULL, product TEXT NOT NULL, rows TEXT NOT NULL,
    PRIMARY KEY (date, product))`,
];
const ready = new WeakSet();
export async function ensureTradingTables(db) {
  if (ready.has(db)) return;
  await db.batch(TRADING_TABLES.map((sql) => db.prepare(sql)));
  ready.add(db);
}

registerConnector('eurex-trading-report', {
  streams: true,
  accepts: ['.txt'],
  maxBytes: MAX_BYTES,
  description: 'a sectioned host print report (print-report.js) configured for Eurex "Trading Quantities": the business date from the file-name pattern, the checks of trading-report.js; Index Information read past',
  read: async (input, plan = {}) => {
    const source = input.source || bytesSource(input.name, input.bytes || new Uint8Array(0));
    if (source.size > MAX_BYTES) throw refuse(`${input.name}: at most ${MAX_BYTES} bytes, this one has ${source.size}`);
    const hit = matchNamePattern(plan.pattern, input.name);
    if (!hit?.date) throw refuse(`${input.name}: the file name gives no business date (the plan's pattern ${plan.pattern || 'is empty'})`);
    const text = new TextDecoder('latin1').decode(await source.read(0, source.size));
    let report;
    try {
      report = parseTradingReport(text, { date: hit.date });
    } catch (e) {
      throw refuse(`${input.name}: ${e.message}`);
    }
    return { files: [{ name: input.name, report, size: source.size }] };
  },
});

/** the pages one report changes: its day in en and de, both overviews (the newest stored) */
async function pagesFor(db, summary, { file, at }) {
  const { results } = await db.prepare('SELECT date, file, at, summary FROM trading_reports ORDER BY date DESC').bind().all();
  const dates = results.map((r) => r.date);
  const newest = results[0];
  const newestSummary = JSON.parse(newest.summary);
  return [
    tradingDayPage(summary, 'en', { file, at }),
    tradingDayPage(summary, 'de', { file, at }),
    tradingOverviewPage(newestSummary, dates, 'en', { file: newest.file, at: newest.at }),
    tradingOverviewPage(newestSummary, dates, 'de', { file: newest.file, at: newest.at }),
  ];
}

export async function writeTradingVolumes(env, {
  files, plan, step = () => {}, fetcher = outbound,
}) {
  const file = (files || []).find((f) => f.report);
  if (!file) throw refuse('no report was read');
  if (!canPublish(env, TRADING_PATHS.en)) {
    throw new ApiError(503, 'no-key', 'no publish key for dbg-eurex (ADMIN_API_KEY_EUREX): nothing written');
  }
  const db = env.IMPORTS;
  await ensureTradingTables(db);
  const { report } = file;
  const at = new Date().toISOString();
  const summary = tradingSummary(report);
  const perProduct = futuresByProduct(report);
  step('check', {
    date: report.date,
    options: summary.counts.options,
    futures: summary.counts.futures,
    overview: summary.counts.overview,
    testdata: report.testdata,
  });
  const before = await db.prepare('SELECT date FROM trading_reports WHERE date = ?').bind(report.date).first();
  const testdata = report.testdata ? 1 : 0;
  const statements = [
    db.prepare('DELETE FROM trading_report_futures WHERE date = ?').bind(report.date),
    db.prepare(`INSERT INTO trading_reports (date, file, at, time, testdata, summary) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(date) DO UPDATE SET file = excluded.file, at = excluded.at, time = excluded.time,
      testdata = excluded.testdata, summary = excluded.summary`)
      .bind(report.date, file.name, at, report.time, testdata, JSON.stringify(summary)),
    ...[...perProduct].map(([product, rows]) => db.prepare('INSERT INTO trading_report_futures (date, product, rows) VALUES (?, ?, ?)')
      .bind(report.date, product, JSON.stringify(rows))),
  ];
  // D1 takes up to 100 statements a batch
  for (let i = 0; i < statements.length; i += 100) {
    // eslint-disable-next-line no-await-in-loop
    await db.batch(statements.slice(i, i + 100));
  }
  const { results: kept } = await db.prepare('SELECT date FROM trading_reports ORDER BY date DESC').bind().all();
  const old = kept.slice(KEEP_DAYS).map((r) => r.date);
  if (old.length) {
    await db.batch(old.flatMap((d) => [
      db.prepare('DELETE FROM trading_reports WHERE date = ?').bind(d),
      db.prepare('DELETE FROM trading_report_futures WHERE date = ?').bind(d),
    ]));
  }
  step('store', {
    date: report.date, products: perProduct.size, replaced: Boolean(before), removed: old.length,
  });
  const pages = await pagesFor(db, summary, { file: file.name, at });
  const count = {
    published: 0, exists: 0, failed: 0,
  };
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    /* eslint-disable no-await-in-loop */
    const own = await db.prepare('SELECT feed FROM docs WHERE path = ?').bind(page.path).first();
    const there = own?.feed === FEED ? null : await fetcher(`${PREVIEW}${page.path}`, { headers: { 'cache-control': 'no-cache' } });
    if (there && there.status === 200) {
      count.exists += 1;
      step('page', { path: page.path, exists: true });
    } else {
      const published = await publishPage(env, page, FEED, () => {}, fetcher);
      if (published.ok) count.published += 1;
      else count.failed += 1;
      step('page', { path: page.path, preview: published.preview ?? null, publish: published.publish ?? null });
    }
    /* eslint-enable no-await-in-loop */
  }
  const newest = kept[0]?.date ?? report.date;
  return {
    ok: count.failed === 0,
    summary: {
      checked: 1,
      added: before ? 0 : 1,
      changed: before ? 1 : 0,
      removed: old.length,
      businessDate: report.date,
      newest,
      testdata: report.testdata,
      pages: count.published,
      exists: count.exists,
      failed: count.failed,
    },
    title: `${plan.plan}: Handelstag ${report.date}${report.date === newest ? ' (neuester)' : ` (neuester: ${newest})`}`,
    path: pages[0].path,
    ...(count.failed ? { error: `${count.failed} of ${pages.length} pages were not published` } : {}),
  };
}

registerTarget('eurex-trading-volumes', {
  required: [],
  description: 'the daily trading-volume pages of dbg-eurex (en, de) and their figures in D1, from a Eurex "Trading Quantities" report',
  write: writeTradingVolumes,
});
