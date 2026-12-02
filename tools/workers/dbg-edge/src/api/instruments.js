/**
 * GET /api/instruments/search: structured instrument search over the D1 database INSTRUMENTS,
 * built by tools/instruments/build.py from public reference data (Xetra tradable instruments,
 * Eurex products) plus invented certificates and warrants: test data, marked `testData: true` in
 * the answer (D1 column `synthetic` = 1; the column keeps its name and only marks generated test
 * rows, not synthetic products in the financial sense).
 *
 * Two statements per search, sent as one D1 batch (one round trip, the D1 connection costs more
 * than most queries): the items, and one row with the hit count, the total and all facet
 * counts. Without search words the counts come from facet_cube (one row per combination of facet
 * values, about 200k rows instead of 2M); with words the FTS match runs into a materialized set
 * that every count reads. Real rows have the lowest ids, so ordering by id lists them first.
 *
 * Cost stays bounded (D1 answers 'overloaded' to a few heavy queries in a row): the hit count is
 * exact (it reads the FTS index only). Real instruments among the hits (the lowest ids, before
 * the first test-data row) are counted one by one; of the test-data hits, with more than
 * INSTRUMENTS_SAMPLE, the counts read only the first ones in id order, each weighted so that
 * they stand for all test-data hits, and the answer says `estimated` (a quarter of the hits,
 * between INSTRUMENTS_SAMPLE_MIN and INSTRUMENTS_SAMPLE). The test-data rows were
 * generated in random order, so the first hits are a fair sample; reading every k-th hit instead
 * walked all hits and fetched rows from all over the table (200-450 ms of D1 time for a broad
 * word not read before). The one-minute cron runs two frequent words in turn (warmWords), so the
 * table pages a first search reads are mostly in D1's memory. Sorting by name or maturity
 * refuses more than INSTRUMENTS_SORT_MAX hits; with words in the same batch as the counts (the
 * guard is part of the page query, order 139), by filters only after the count.
 */
import { ApiError } from './http.js';
import { isOwnKey } from './own-key.js';

export const FILTERS = ['type', 'issuer', 'underlying', 'currency', 'venue'];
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
const SAMPLE = 10000; // first hits read for the counts of a broad search (INSTRUMENTS_SAMPLE)
const SAMPLE_MIN = 2000; // … and at least (INSTRUMENTS_SAMPLE_MIN), else a quarter of the hits
const SORT_MAX = 250000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
const WKN = /^(?=.*\d)[A-Z0-9]{6}$/;

/** true for a search by ISIN or WKN (one indexed lookup, no full-text match) */
export const isCode = (q) => ISIN.test(String(q || '').trim().toUpperCase())
  || WKN.test(String(q || '').trim().toUpperCase());

/**
 * The words of a search as FTS5 terms, quotes and operators dropped; or null. Words are prefixes
 * ("dax"*), single letters exact: a one-letter prefix would match nearly every instrument.
 */
export function ftsQuery(q) {
  const all = (q || '').toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!all) return null;
  // next to longer words a single letter is dropped: typing 'turbo d' keeps the turbo hits
  const words = all.some((w) => w.length > 1) ? all.filter((w) => w.length > 1) : all;
  return words.slice(0, 8).map((w) => (w.length > 1 ? `"${w}"*` : `"${w}"`)).join(' ');
}

/** Row ids of the FTS hits; with a limit the first ones in id order (FTS5 reads them in order). */
const ftsRows = (ph, limit) => `SELECT rowid FROM instruments_fts WHERE instruments_fts MATCH ${ph}${
  limit ? ` ORDER BY rowid LIMIT ${limit}` : ''}`;

const bad = (message) => new ApiError(400, 'bad-request', message);

/**
 * Server-Timing header value: [{ name, dur, desc }] -> 'count;dur=812.4, cache;desc="miss"'.
 * The search reports each D1 round trip as the Worker sees it (count, batch) and the time D1
 * spent on each statement (…-db, meta.duration): the difference is connection and queueing.
 */
export function timingHeader(parts) {
  return parts.map(({ name, dur, desc }) => [
    name,
    ...(desc ? [`desc="${desc}"`] : []),
    ...(Number.isFinite(dur) ? [`dur=${Math.round(dur * 10) / 10}`] : []),
  ].join(';')).join(', ');
}

const dbTime = (result) => result?.meta?.duration;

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
    const ph = p(ftsQuery(q));
    list.push({
      words: true, fts: ftsQuery(q), ph, sql: `id IN (${ftsRows(ph)})`, first: (n) => `id IN (${ftsRows(ph, n)})`,
    });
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
 * One statement, one row: the hit count of the words (null without words), the total, and per
 * facet a JSON list of [value, count] pairs that ignores the facet's own condition. Scalar
 * subqueries, not UNION ALL: D1 rejects compound SELECTs of 7 terms. Without words, a facet left
 * without conditions reads facet_all. With words, m holds the first `sample` hits, each weighted
 * so that together they count as many as all hits.
 */
function statsSql(list, sample) {
  const words = list.find((c) => c.words);
  const rest = list.filter((c) => !c.words);
  const from = words ? 'm' : 'facet_cube';
  const sum = 'CAST(ROUND(SUM(n)) AS INTEGER)';
  const total = !words && !rest.length
    ? "SELECT SUM(n) FROM facet_all WHERE facet = 'venue'"
    : `SELECT ${sum} FROM ${from} ${where(rest)}`;
  const facets = FACETS.map(([key, column]) => {
    const own = rest.filter((c) => c.facet !== key);
    const counts = !words && !own.length
      ? `SELECT value AS v, n FROM facet_all WHERE facet = '${column}'`
      : `SELECT ${column} AS v, ${sum} AS n FROM ${from}
        ${where([...own, { sql: `${column} IS NOT NULL` }])} GROUP BY ${column}`;
    return `(SELECT json_group_array(json_array(v, n)) FROM (${counts} ORDER BY n DESC LIMIT ${FACET_SIZE}))
      AS ${column}`;
  });
  let cte = '';
  let hits = 'NULL';
  let weight = '1';
  if (words?.fts) {
    // lo: the first test-data id (column synthetic = 1; real rows come before it);
    // without test rows all are real
    const match = `SELECT rowid FROM instruments_fts WHERE instruments_fts MATCH ${words.ph} AND rowid`;
    cte = `WITH lo AS MATERIALIZED (SELECT COALESCE((SELECT id FROM instruments WHERE synthetic = 1 ORDER BY id LIMIT 1),
        9223372036854775807) AS v),
      hits AS (SELECT COUNT(*) AS n FROM instruments_fts WHERE instruments_fts MATCH ${words.ph}),
      s AS MATERIALIZED (SELECT ${DIMS}, id < (SELECT v FROM lo) AS real FROM instruments
        WHERE id IN (${match} < (SELECT v FROM lo))
        OR id IN (${match} >= (SELECT v FROM lo) ORDER BY rowid
          LIMIT (SELECT MIN(${sample.max}, MAX(${sample.min}, n / 4)) FROM hits))),
      w AS (SELECT ((SELECT n FROM hits) - TOTAL(real)) / MAX(1, COUNT(*) - TOTAL(real)) AS k FROM s),
      m AS MATERIALIZED (SELECT ${DIMS}, CASE WHEN real THEN 1.0 ELSE (SELECT k FROM w) END AS n FROM s) `;
    hits = '(SELECT n FROM hits)';
    weight = '(SELECT k FROM w)';
  } else if (words) {
    cte = `WITH m AS MATERIALIZED (SELECT ${DIMS}, 1 AS n FROM instruments ${where([words])}) `;
  }
  return `${cte}SELECT ${hits} AS hits, ${weight} AS weight, (${total}) AS total, ${facets.join(',\n')}`;
}

/**
 * The items statement (without LIMIT): with words and the relevance order, the FTS list in rowid
 * order (it stops after the page); else the matching rows in the asked order. A sort with words
 * reads and sorts every hit (EXPLAIN QUERY PLAN: the FTS list, a rowid lookup per hit, USE TEMP
 * B-TREE FOR ORDER BY), so since order 139 it carries the size guard itself: a constant condition
 * (the FTS count, which reads the index only) that SQLite checks once before the loop, so the
 * count and the page go to D1 in one batch and nothing is read over the limit.
 */
export function itemsSql(list, sort, { sortMax = null } = {}) {
  const words = list.find((c) => c.words);
  if (words?.fts && sort === 'relevance') {
    return `SELECT ${ITEM.split(', ').map((c) => `i.${c} AS ${c}`).join(', ')}
      FROM instruments_fts JOIN instruments i ON i.id = instruments_fts.rowid
      ${where([{ sql: `instruments_fts MATCH ${words.ph}` }, ...list.filter((c) => !c.words)])}
      ORDER BY instruments_fts.rowid`;
  }
  const guard = words?.fts && sortMax !== null
    ? [{ sql: `(SELECT COUNT(*) FROM instruments_fts WHERE instruments_fts MATCH ${words.ph}) <= ${Number(sortMax)}` }]
    : [];
  return `SELECT ${ITEM} FROM instruments ${where([...list, ...guard])} ORDER BY ${ORDER[sort]}`;
}

export async function instruments(url, env) {
  const db = env.INSTRUMENTS;
  if (!db) throw new ApiError(503, 'unavailable', 'the instrument database is not bound');
  const params = url.searchParams;
  const limit = whole(params.get('limit'), 20, MAX_LIMIT, 'limit');
  const offset = whole(params.get('offset'), 0, MAX_OFFSET, 'offset');
  const sort = params.get('sort') || 'relevance';
  if (!isOwnKey(ORDER, sort)) throw bad(`sort must be one of ${Object.keys(ORDER).join(', ')}`);
  const { list, args } = conditions(params);
  const words = list.find((c) => c.words);
  // a quarter of the hits, at least min, at most max: the first hits of a word with 16k hits
  // spread over most of the table, so each one read costs a page
  const sample = {
    max: Number(env.INSTRUMENTS_SAMPLE) || SAMPLE,
    min: Number(env.INSTRUMENTS_SAMPLE_MIN) || SAMPLE_MIN,
  };
  const timing = [];
  const clock = () => Date.now();
  const sortMax = Number(env.INSTRUMENTS_SORT_MAX) || SORT_MAX;
  const page = (sql) => db.prepare(`${sql} LIMIT ${limit} OFFSET ${offset}`).bind(...args);
  // a sort with words: the guard in the page query, so the count and the page share one batch
  const guarded = sort !== 'relevance' && Boolean(words?.fts);
  const itemsStatement = page(itemsSql(list, sort, guarded ? { sortMax } : {}));
  const statsStatement = db.prepare(statsSql(list, sample)).bind(...args);
  let rows;
  let stats;
  const start = clock();
  if (sort === 'relevance' || guarded) {
    [rows, stats] = await db.batch([itemsStatement, statsStatement]);
    timing.push({ name: 'batch', dur: clock() - start });
    if (guarded) {
      const found = stats.results[0]?.total ?? 0;
      if (found > sortMax) {
        throw new ApiError(400, 'too-broad', `sorting needs at most ${sortMax} hits, found ${found}: filter or add words`);
      }
      // the words alone have more hits than the guard allows, the filters fewer: again, unguarded
      if ((stats.results[0]?.hits ?? 0) > sortMax) {
        const again = clock();
        rows = await page(itemsSql(list, sort)).all();
        timing.push({ name: 'items', dur: clock() - again });
      }
    }
  } else {
    // a sort by filters only reads every match: count first, refuse what would overload D1
    stats = await statsStatement.all();
    timing.push({ name: 'stats', dur: clock() - start });
    const found = stats.results[0]?.total ?? 0;
    if (found > sortMax) {
      throw new ApiError(400, 'too-broad', `sorting needs at most ${sortMax} hits, found ${found}: filter or add words`);
    }
    const second = clock();
    rows = await itemsStatement.all();
    timing.push({ name: 'items', dur: clock() - second });
  }
  timing.push({ name: 'items-db', dur: dbTime(rows) }, { name: 'stats-db', dur: dbTime(stats) });
  const row = stats.results[0] || {};
  const hits = row.hits ?? null;
  const exactWords = hits !== null && list.length === 1;
  const total = exactWords ? hits : (row.total ?? 0);
  // sampled counts can overshoot: a facet without its own filter never counts more than the total
  const cap = (key, n) => (list.some((c) => c.facet === key) ? n : Math.min(n, total));
  const facets = Object.fromEntries(FACETS.map(([key, column]) => [
    key, Object.fromEntries(JSON.parse(row[column] || '[]').map(([v, n]) => [v, cap(key, n)])),
  ]));
  // the D1 column `synthetic` marks generated test rows; the answer calls it testData
  const items = rows.results.map(({ synthetic, ...r }) => ({ ...r, testData: Boolean(synthetic) }));
  return {
    body: {
      total, estimated: (row.weight ?? 1) > 1, offset, limit, items, facets,
    },
    meta: {
      source: 'Xetra tradable instruments and Eurex products (public reference data) plus invented certificates and warrants (test data)',
      asOf: env.INSTRUMENTS_AS_OF || null,
      delayMinutes: null,
      mock: items.some((i) => i.testData),
    },
    maxAge: 60,
    timing,
  };
}

/** Frequent search words (underlyings, product kinds): the cron runs them in turn. */
export const WARM_WORDS = ['dax', 'siemens', 'turbo', 'call', 'allianz', 'gold', 'commerzbank', 'put', 'sap',
  'long', 'nvidia', 'faktor', 'deutsche', 'short', 'bitcoin', 'bonus', 'tesla', 'discount', 'mdax', 'basf',
  'rheinmetall', 'express', 'stoxx', 'bayer', 'apple', 'nasdaq', 'telekom', 'infineon', 'mercedes', 'tecdax',
  'bmw', 'adidas', 'amazon', 'microsoft', 'volkswagen', 'airbus', 'rwe', 'vonovia', 'zalando', 'henkel',
  'merck', 'fresenius', 'continental', 'beiersdorf', 'daimler', 'symrise', 'hannover', 'münchener', 'mtu',
  'heidelberg', 'dhl', 'alphabet', 'meta', 'netflix', 'amd', 'palantir', 'silber', 'brent', 'wti', 'nikkei',
  'dow', 'eur', 'aktienanleihe', 'index', 'healthineers', 'energy', 'börse'];

/** The two warm words of the minute of `now`: each word in WARM_WORDS.length / 2 min */
export function warmWords(now) {
  const minute = Math.floor(now.getTime() / 60000);
  const n = WARM_WORDS.length;
  return [WARM_WORDS[(2 * minute) % n], WARM_WORDS[(2 * minute + 1) % n]];
}

/** the most hits a warm word's sorted page reads (order 139); broader words skip it (the guard) */
export const WARM_SORT_MAX = 50000;

/**
 * Cron: runs the search of the two warm words one after the other (never together: D1 answers
 * 'overloaded' to heavy queries in a row), so the FTS lists and the table pages a first search
 * reads stay in D1's memory. Since order 139 also each word's name-sorted first page: a sort reads
 * every hit row (the unsorted search reads only the first ones), so without it the first sorted
 * search of a word read them from storage (2.5 s of D1 time for "siemens", 106 ms when in memory).
 * Guarded at WARM_SORT_MAX hits. A busy database just skips the turn.
 */
export async function warmInstruments(env, now = new Date()) {
  if (!env.INSTRUMENTS) return;
  // eslint-disable-next-line no-restricted-syntax
  for (const word of warmWords(now)) {
    // eslint-disable-next-line no-await-in-loop
    await instruments(new URL(`https://warm.invalid/api/instruments/search?q=${encodeURIComponent(word)}`), env)
      .catch(() => {});
    const fts = ftsQuery(word);
    if (fts) {
      const words = {
        words: true, fts, ph: '?1', sql: `id IN (${ftsRows('?1')})`,
      };
      // eslint-disable-next-line no-await-in-loop
      await env.INSTRUMENTS.prepare(`${itemsSql([words], 'name', { sortMax: WARM_SORT_MAX })} LIMIT 20`).bind(fts).all()
        .catch(() => {});
    }
  }
}
