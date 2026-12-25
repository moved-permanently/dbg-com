/**
 * The futures figures of the newest imported "Trading Quantities" report (order 209, D1 tables of
 * import/trading-plan.js), for /api/market/eurex/futures/{product}; and the futures figures the
 * route read from www.eurex.com, kept for the showcase report (import/showcase-trading.js), so it
 * needs no www read of its own. Tests: test/trading-plan.test.mjs.
 */

/**
 * the newest stored report's figures of one futures product: { date, file, testdata, rows } or
 * null (no report, no D1, the product not in the newest report); never an older report's
 */
export async function newestFuturesFigures(env, product) {
  if (!env?.IMPORTS) return null;
  try {
    const newest = await env.IMPORTS.prepare('SELECT date, file, testdata FROM trading_reports ORDER BY date DESC LIMIT 1').bind().first();
    if (!newest) return null;
    const row = await env.IMPORTS.prepare('SELECT rows FROM trading_report_futures WHERE date = ? AND product = ?')
      .bind(newest.date, product).first();
    if (!row) return null;
    return {
      date: newest.date,
      file: newest.file,
      testdata: Boolean(newest.testdata),
      rows: JSON.parse(row.rows),
    };
  } catch {
    return null;
  }
}

const SEEN_TABLE = `CREATE TABLE IF NOT EXISTS futures_seen (product TEXT PRIMARY KEY, at TEXT NOT NULL,
  expiries TEXT NOT NULL)`;
/** at most one write per product and 10 minutes per Worker instance (per D1 binding) */
const SEEN_EVERY_MS = 10 * 60000;
const seenAt = new WeakMap();

/**
 * keeps www's figures of a product (expiry, volume, open interest, last, settlement). Before a
 * trading day starts www shows no volume at all: such figures never replace kept ones.
 */
export async function keepFuturesSeen(env, product, expiries, now = Date.now()) {
  const db = env?.IMPORTS;
  if (!db || typeof db !== 'object') return;
  const times = seenAt.get(db) || new Map();
  seenAt.set(db, times);
  if (now - (times.get(product) ?? -Infinity) < SEEN_EVERY_MS) return;
  times.set(product, now);
  const rows = (expiries || []).map((e) => ({
    expiry: e.expiry,
    volume: e.volume ?? null,
    openInterest: e.openInterest ?? null,
    last: e.last ?? null,
    settlement: e.settlement ?? null,
  }));
  const conflict = rows.some((r) => r.volume > 0)
    ? 'DO UPDATE SET at = excluded.at, expiries = excluded.expiries' : 'DO NOTHING';
  try {
    await db.prepare(SEEN_TABLE).run();
    await db.prepare(`INSERT INTO futures_seen (product, at, expiries) VALUES (?, ?, ?)
      ON CONFLICT(product) ${conflict}`)
      .bind(product, new Date(now).toISOString(), JSON.stringify(rows)).run();
  } catch {
    // a help for the showcase file, never a reason to fail the quotes
  }
}

/** www's futures figures the route kept: [{ product, at, expiries }] */
export async function futuresSeen(env) {
  if (!env?.IMPORTS) return [];
  try {
    const { results } = await env.IMPORTS.prepare('SELECT product, at, expiries FROM futures_seen ORDER BY product').bind().all();
    return (results || []).map((r) => ({
      product: r.product, at: r.at, expiries: JSON.parse(r.expiries),
    }));
  } catch {
    return [];
  }
}
