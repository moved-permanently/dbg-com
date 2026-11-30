/**
 * GET /api/instruments/search: structured instrument search over the D1 database INSTRUMENTS,
 * built by tools/instruments/build.py from public reference data (Xetra tradable instruments,
 * Eurex products) plus synthetic certificates and warrants marked `synthetic`.
 */
import { ApiError } from './http.js';

const FILTERS = ['type', 'issuer', 'underlying', 'currency', 'venue'];
const FACETS = [...FILTERS.map((f) => [f, f]), ['maturityYear', 'maturity_year']];
const ORDER = {
  relevance: 'synthetic, id',
  name: 'name, id',
  maturity: 'maturity IS NULL, maturity, id',
};
const ITEM = 'isin, wkn, symbol, name, type, issuer, underlying, currency, venue, maturity, strike, segment, synthetic';
const FTS = 'id IN (SELECT rowid FROM instruments_fts WHERE instruments_fts MATCH ?)';
const FACET_SIZE = 20;
const MAX_VALUES = 10; // per filter; D1 binds at most 100 values per statement
const MAX_LIMIT = 100;
const MAX_OFFSET = 10000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
const WKN = /^(?=.*\d)[A-Z0-9]{6}$/;

/** The words of a search as FTS5 prefix terms ("dax"*), quotes and operators dropped; or null. */
export function ftsQuery(q) {
  const words = (q || '').toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return words ? words.slice(0, 8).map((w) => `"${w}"*`).join(' ') : null;
}

const bad = (message) => new ApiError(400, 'bad-request', message);

function whole(value, fallback, max, name) {
  if (value === null || value === '') return fallback;
  if (!/^\d+$/.test(value) || Number(value) > max) throw bad(`${name} must be a whole number up to ${max}`);
  return Number(value);
}

/** The search as SQL conditions; `facet` names the facet a condition filters. */
function conditions(params) {
  const list = [];
  const q = (params.get('q') || '').trim();
  if (q.length > 100) throw bad('q is longer than 100 characters');
  const code = q.toUpperCase();
  if (ISIN.test(code)) list.push({ sql: 'isin = ?', args: [code] });
  else if (WKN.test(code)) list.push({ sql: 'wkn = ?', args: [code] });
  else if (ftsQuery(q)) list.push({ sql: FTS, args: [ftsQuery(q)] });
  FILTERS.forEach((facet) => {
    const values = params.getAll(facet).filter(Boolean).slice(0, MAX_VALUES);
    if (values.length) {
      list.push({ facet, sql: `${facet} IN (${values.map(() => '?').join(', ')})`, args: values });
    }
  });
  ['maturityFrom', 'maturityTo'].forEach((name, i) => {
    const value = params.get(name);
    if (!value) return;
    if (!DATE.test(value)) throw bad(`${name} must be YYYY-MM-DD`);
    list.push({ facet: 'maturityYear', sql: `maturity ${i ? '<=' : '>='} ?`, args: [value] });
  });
  const scope = params.get('scope');
  if (scope === 'eurex') list.push({ sql: "venue = 'Eurex'", args: [] });
  else if (scope && scope !== 'all') throw bad('scope must be eurex or all');
  return list;
}

const where = (list) => (list.length ? `WHERE ${list.map((c) => c.sql).join(' AND ')}` : '');
const args = (list) => list.flatMap((c) => c.args);

/** Counts per value of one facet under all conditions but its own (precomputed when none left). */
function facetStatement(db, key, column, list) {
  const rest = list.filter((c) => c.facet !== key);
  if (!rest.length) {
    return db.prepare('SELECT value, n FROM facet_all WHERE facet = ? ORDER BY n DESC LIMIT ?')
      .bind(column, FACET_SIZE);
  }
  const cond = [...rest, { sql: `${column} IS NOT NULL`, args: [] }];
  return db.prepare(`SELECT ${column} AS value, COUNT(*) AS n FROM instruments ${where(cond)}
    GROUP BY ${column} ORDER BY n DESC LIMIT ?`).bind(...args(cond), FACET_SIZE);
}

export async function instruments(url, env) {
  const db = env.INSTRUMENTS;
  if (!db) throw new ApiError(503, 'unavailable', 'the instrument database is not bound');
  const params = url.searchParams;
  const limit = whole(params.get('limit'), 20, MAX_LIMIT, 'limit');
  const offset = whole(params.get('offset'), 0, MAX_OFFSET, 'offset');
  const sort = params.get('sort') || 'relevance';
  if (!ORDER[sort]) throw bad(`sort must be one of ${Object.keys(ORDER).join(', ')}`);
  const list = conditions(params);
  const total = list.length
    ? db.prepare(`SELECT COUNT(*) AS n FROM instruments ${where(list)}`).bind(...args(list))
    : db.prepare("SELECT SUM(n) AS n FROM facet_all WHERE facet = 'venue'").bind();
  const [rows, count, ...facets] = await db.batch([
    db.prepare(`SELECT ${ITEM} FROM instruments ${where(list)} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`)
      .bind(...args(list), limit, offset),
    total,
    ...FACETS.map(([key, column]) => facetStatement(db, key, column, list)),
  ]);
  const items = rows.results.map((r) => ({ ...r, synthetic: Boolean(r.synthetic) }));
  return {
    body: {
      total: count.results[0]?.n ?? 0,
      offset,
      limit,
      items,
      facets: Object.fromEntries(FACETS.map(([key], i) => [
        key, Object.fromEntries(facets[i].results.map((r) => [r.value, r.n])),
      ])),
    },
    meta: {
      source: 'Xetra tradable instruments and Eurex products (public reference data) plus synthetic certificates and warrants',
      asOf: null,
      delayMinutes: null,
      mock: items.some((i) => i.synthetic),
    },
    maxAge: 60,
  };
}
