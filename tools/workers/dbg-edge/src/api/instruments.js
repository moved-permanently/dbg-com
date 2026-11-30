/**
 * GET /api/instruments/search: structured instrument search over the D1 database INSTRUMENTS,
 * built by tools/instruments/build.py from public reference data (Xetra tradable instruments,
 * Eurex products) plus synthetic certificates and warrants marked `synthetic`.
 *
 * Two statements per search: the items, and one for the total plus all facet counts. Without
 * search words the counts come from facet_cube (one row per combination of facet values, about
 * 200k rows instead of 2M); with words the FTS match runs once into a materialized set that every
 * count reads. Real rows have the lowest ids, so ordering by id lists them first.
 */
import { ApiError } from './http.js';

const FILTERS = ['type', 'issuer', 'underlying', 'currency', 'venue'];
const FACETS = [...FILTERS.map((f) => [f, f]), ['maturityYear', 'maturity_year']];
const DIMS = 'type, issuer, underlying, currency, venue, maturity, maturity_year';
const ORDER = {
  relevance: 'id',
  name: 'name, id',
  maturity: 'maturity IS NULL, maturity, id',
};
const ITEM = 'isin, wkn, symbol, name, type, issuer, underlying, currency, venue, maturity, strike, segment, synthetic';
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

/**
 * The search as SQL conditions with numbered parameters (?1, ?2 …), so one statement can use a
 * condition several times while binding each value once. `facet` names the facet a condition
 * filters; `words` marks the ISIN, WKN or full-text condition.
 */
function conditions(params) {
  const list = [];
  const args = [];
  const p = (value) => { args.push(value); return `?${args.length}`; };
  const q = (params.get('q') || '').trim();
  if (q.length > 100) throw bad('q is longer than 100 characters');
  const code = q.toUpperCase();
  if (ISIN.test(code)) list.push({ words: true, sql: `isin = ${p(code)}` });
  else if (WKN.test(code)) list.push({ words: true, sql: `wkn = ${p(code)}` });
  else if (ftsQuery(q)) {
    const match = `SELECT rowid FROM instruments_fts WHERE instruments_fts MATCH ${p(ftsQuery(q))}`;
    list.push({ words: true, sql: `id IN (${match})` });
  }
  FILTERS.forEach((facet) => {
    const values = params.getAll(facet).filter(Boolean).slice(0, MAX_VALUES);
    if (values.length) list.push({ facet, sql: `${facet} IN (${values.map(p).join(', ')})` });
  });
  ['maturityFrom', 'maturityTo'].forEach((name, i) => {
    const value = params.get(name);
    if (!value) return;
    if (!DATE.test(value)) throw bad(`${name} must be YYYY-MM-DD`);
    list.push({ facet: 'maturityYear', sql: `maturity ${i ? '<=' : '>='} ${p(value)}` });
  });
  const scope = params.get('scope');
  if (scope === 'eurex') list.push({ sql: "venue = 'Eurex'" });
  else if (scope && scope !== 'all') throw bad('scope must be eurex or all');
  return { list, args };
}

const where = (list) => (list.length ? `WHERE ${list.map((c) => c.sql).join(' AND ')}` : '');

/**
 * One statement for the total ('' row) and every facet ignoring its own condition. Without
 * words, a facet left without conditions reads the precomputed facet_all.
 */
function statsSql(list) {
  const words = list.find((c) => c.words);
  const rest = list.filter((c) => !c.words);
  const from = words ? 'm' : 'facet_cube';
  const total = !words && !rest.length
    ? "SELECT '' AS facet, NULL AS value, SUM(n) AS n FROM facet_all WHERE facet = 'venue'"
    : `SELECT '' AS facet, NULL AS value, SUM(n) AS n FROM ${from} ${where(rest)}`;
  const facets = FACETS.map(([key, column]) => {
    const own = rest.filter((c) => c.facet !== key);
    const sql = !words && !own.length
      ? `SELECT '${column}', value, n FROM facet_all WHERE facet = '${column}'`
      : `SELECT '${column}', ${column}, SUM(n) AS n FROM ${from}
        ${where([...own, { sql: `${column} IS NOT NULL` }])} GROUP BY ${column}`;
    return `SELECT * FROM (${sql} ORDER BY n DESC LIMIT ${FACET_SIZE})`;
  });
  const cte = words ? `WITH m AS MATERIALIZED (SELECT ${DIMS}, 1 AS n FROM instruments ${where([words])}) ` : '';
  return cte + [total, ...facets].join('\nUNION ALL ');
}

export async function instruments(url, env) {
  const db = env.INSTRUMENTS;
  if (!db) throw new ApiError(503, 'unavailable', 'the instrument database is not bound');
  const params = url.searchParams;
  const limit = whole(params.get('limit'), 20, MAX_LIMIT, 'limit');
  const offset = whole(params.get('offset'), 0, MAX_OFFSET, 'offset');
  const sort = params.get('sort') || 'relevance';
  if (!ORDER[sort]) throw bad(`sort must be one of ${Object.keys(ORDER).join(', ')}`);
  const { list, args } = conditions(params);
  const [rows, stats] = await db.batch([
    db.prepare(`SELECT ${ITEM} FROM instruments ${where(list)} ORDER BY ${ORDER[sort]}
      LIMIT ${limit} OFFSET ${offset}`).bind(...args),
    db.prepare(statsSql(list)).bind(...args),
  ]);
  const byColumn = Object.fromEntries(FACETS.map(([key, column]) => [column, key]));
  const facets = Object.fromEntries(FACETS.map(([key]) => [key, {}]));
  let total = 0;
  stats.results.forEach((r) => {
    const [facet, value, n] = Object.values(r);
    if (facet === '') total = n ?? 0;
    else facets[byColumn[facet]][value] = n;
  });
  const items = rows.results.map((r) => ({ ...r, synthetic: Boolean(r.synthetic) }));
  return {
    body: {
      total, offset, limit, items, facets,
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
