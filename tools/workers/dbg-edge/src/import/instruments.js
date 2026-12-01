/**
 * Instrument feed for the product search: a CSV of instruments (as an issuer or the exchange
 * would deliver it) goes straight into the search database (INSTRUMENTS), with its full-text
 * entry and facet counts, so the products are searchable as soon as the import answers.
 *
 * POST /api/import/instruments (same sign-in or token as the page imports; an empty body imports
 * three new demo products). The whole file is checked first: one bad row (missing field, wrong
 * ISIN check digit, bad date, an ISIN twice) refuses the file with 400 and writes nothing.
 * A known ISIN is updated; facet counts follow new, updated and removed rows (an update that
 * moves a row to another facet value counts it out of the old one and into the new one).
 * Imported rows are test data (testData true, D1 column synthetic = 1): they come from a demo feed.
 */
import { ApiError } from '../api/http.js';
import { instruments as searchInstruments } from '../api/instruments.js';
import { searchChanged } from '../api/search-cache.js';
import { splitLine } from './render.js';

const REQUIRED = ['isin', 'name', 'type', 'venue'];
const OPTIONAL = ['wkn', 'symbol', 'issuer', 'underlying', 'currency', 'maturity', 'strike', 'segment'];
const FACETS = ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturity_year'];
const MAX_ROWS = 500;
const HOST = 'https://deutsche-boerse.goeslive.today';

const bad = (message) => new ApiError(400, 'bad-feed', message);

/** ISIN: two letters, nine letters or digits, and the Luhn check digit over their numeric form. */
export function validIsin(isin) {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(String(isin))) return false;
  const digits = isin.slice(0, 11).split('').map((c) => parseInt(c, 36)).join('');
  let sum = 0;
  let double = true;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let v = Number(digits[i]);
    if (double) v = v * 2 > 9 ? v * 2 - 9 : v * 2;
    sum += v;
    double = !double;
  }
  return (10 - (sum % 10)) % 10 === Number(isin[11]);
}

/** The rows of an instrument CSV; throws a 400 naming the first bad row (file line number). */
export function parseInstruments(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  const head = splitLine(lines[0] || '').map((h) => h.toLowerCase());
  const missing = REQUIRED.filter((c) => !head.includes(c));
  if (missing.length) throw bad(`the file needs the columns ${REQUIRED.join(', ')}; missing: ${missing.join(', ')}`);
  if (lines.length < 2) throw bad('the file has no rows');
  if (lines.length - 1 > MAX_ROWS) throw bad(`at most ${MAX_ROWS} rows per file`);
  const seen = new Set();
  return lines.slice(1).map((line, i) => {
    const at = `row ${i + 2}`;
    const cells = splitLine(line);
    const row = {};
    [...REQUIRED, ...OPTIONAL].forEach((c) => {
      const value = head.includes(c) ? cells[head.indexOf(c)] : '';
      if (value) row[c] = value;
    });
    REQUIRED.forEach((c) => { if (!row[c]) throw bad(`${at}: ${c} is empty`); });
    if (!validIsin(row.isin)) throw bad(`${at}: ${row.isin} is no valid ISIN (format or check digit)`);
    if (seen.has(row.isin)) throw bad(`${at}: ${row.isin} appears twice in the file`);
    seen.add(row.isin);
    if (row.maturity && !/^\d{4}-\d{2}-\d{2}$/.test(row.maturity)) throw bad(`${at}: maturity must be YYYY-MM-DD`);
    if (row.strike !== undefined) {
      const n = Number(row.strike.replace(/,/g, ''));
      if (!Number.isFinite(n)) throw bad(`${at}: strike is no number`);
      row.strike = n;
    }
    return row;
  });
}

function isinFrom(body) {
  const check = [...Array(10).keys()].find((d) => validIsin(`${body}${d}`));
  return `${body}${check}`;
}

/** Three new demo products; ISINs (QZ…) derive from the second, so every import adds new ones. */
export function sampleInstrumentsCsv(now = new Date()) {
  const stamp = Math.floor(now.getTime() / 1000).toString(36).toUpperCase().padStart(8, '0');
  const rows = [
    ['Turbo Long DAX 24.800 Demo-Feed', 'Knock-out', 'Mainufer Bank', 'DAX', '', '24800'],
    ['Discount Siemens 230 06/27 Demo-Feed', 'Discount-Zertifikat', 'Taunus Capital', 'Siemens', '2027-06-25', '230'],
    ['Faktor Long SAP 5x Demo-Feed', 'Faktor-Zertifikat', 'Westhafen Invest', 'SAP', '', ''],
  ].map(([name, type, issuer, underlying, maturity, strike], i) => {
    const isin = isinFrom(`QZ${stamp}${String.fromCharCode(65 + i)}`);
    return [isin, isin.slice(5, 11), `"${name}"`, type, issuer, underlying, 'EUR', 'Frankfurt', maturity, strike].join(',');
  });
  return `isin,wkn,name,type,issuer,underlying,currency,venue,maturity,strike\n${rows.join('\n')}\n`;
}

const COLUMNS = ['isin', 'wkn', 'symbol', 'name', 'type', 'issuer', 'underlying', 'currency', 'venue', 'maturity',
  'maturity_year', 'strike', 'segment', 'synthetic'];

const values = (row) => {
  const r = {
    ...row,
    maturity_year: row.maturity ? Number(row.maturity.slice(0, 4)) : null,
    // the D1 column `synthetic` marks generated test rows; rows say testData (true unless given)
    synthetic: (row.testData ?? true) ? 1 : 0,
  };
  return COLUMNS.map((c) => (r[c] === undefined ? null : r[c]));
};

const ftsInsert = (db, id, r) => db.prepare(`INSERT INTO instruments_fts (rowid, name, isin, wkn, symbol)
  VALUES (?, ?, ?, ?, ?)`).bind(id, r.name, r.isin, r.wkn ?? null, r.symbol ?? null);

const cube = (row) => [row.type, row.issuer, row.underlying, row.currency, row.venue, row.maturity,
  row.maturity ? Number(row.maturity.slice(0, 4)) : null].map((v) => (v === undefined ? null : v));

/** Statements that count a row in (delta 1) or out (delta -1) of facet_all and facet_cube. */
function facetDelta(db, row, delta) {
  const r = { ...row, maturity_year: row.maturity ? row.maturity.slice(0, 4) : null };
  const counts = FACETS.filter((c) => r[c]).flatMap((c) => [
    db.prepare(`INSERT INTO facet_all (facet, value, n) SELECT ?, ?, 0
      WHERE NOT EXISTS (SELECT 1 FROM facet_all WHERE facet = ? AND value = ?)`).bind(c, String(r[c]), c, String(r[c])),
    db.prepare('UPDATE facet_all SET n = n + ? WHERE facet = ? AND value = ?').bind(delta, c, String(r[c])),
  ]);
  // the search sums n per combination, so a row of -1 counts one out
  return [...counts, db.prepare(`INSERT INTO facet_cube (type, issuer, underlying, currency, venue, maturity,
    maturity_year, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(...cube(row), delta)];
}

const ftsDelete = (db, old) => db.prepare(`INSERT INTO instruments_fts (instruments_fts, rowid, name, isin, wkn, symbol)
  VALUES ('delete', ?, ?, ?, ?, ?)`).bind(old.id, old.name, old.isin, old.wkn, old.symbol);

const OLD_COLUMNS = `id, ${COLUMNS.filter((c) => c !== 'maturity_year').join(', ')}`;

/** Adds one row (test data unless it says `testData: false`), its full-text entry and counts. */
export async function insert(db, row) {
  const { id } = await db.prepare(`INSERT INTO instruments (${COLUMNS.join(', ')})
    VALUES (${COLUMNS.map(() => '?').join(', ')}) RETURNING id`).bind(...values(row)).first();
  await db.batch([ftsInsert(db, id, row), ...facetDelta(db, row, 1)]);
}

/** Overwrites one row (as read from instruments, with its id); counts move when they changed. */
export async function update(db, old, row) {
  const moved = JSON.stringify(cube(old)) !== JSON.stringify(cube(row));
  await db.batch([
    ftsDelete(db, old),
    db.prepare(`UPDATE instruments SET ${COLUMNS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
      .bind(...values(row), old.id),
    ftsInsert(db, old.id, row),
    ...(moved ? [...facetDelta(db, old, -1), ...facetDelta(db, row, 1)] : []),
  ]);
}

/** Deletes one row (as read from instruments, with its id), its full-text entry and its counts. */
export async function remove(db, old) {
  await db.batch([
    ftsDelete(db, old),
    db.prepare('DELETE FROM instruments WHERE id = ?').bind(old.id),
    ...facetDelta(db, old, -1),
  ]);
}

/*
 * A whole file in a few D1 queries (order 60). Cloudflare D1 allows 1,000 queries per Worker
 * invocation, a batch() counting once, and 100 bound parameters per statement
 * (developers.cloudflare.com/d1/platform/limits); row by row, a 500-row file made 1,500. Now:
 * one batch reads the known rows (ISIN lists of at most LOOKUP), the writes go in batches of at
 * most BATCH statements with the facet counts summed over the file, and one batch checks the
 * full-text index for every ISIN. The plan runs (plans.js) keep insert/update/remove.
 */
const LOOKUP = 100;
const BATCH = 500;

/** a list in parts of at most n, in order */
export const chunks = (list, n) => Array.from(
  { length: Math.ceil(list.length / n) },
  (_, i) => list.slice(i * n, i * n + n),
);

/**
 * the net count changes of [row, delta] pairs: { facets: [{ facet, value, n }] in facet order
 * (values in the order first seen), cube: [{ values, n }] }; changes that net to 0 are dropped
 */
export function facetTotals(changes) {
  const facets = new Map();
  const cubes = new Map();
  changes.forEach(([row, delta]) => {
    const r = { ...row, maturity_year: row.maturity ? row.maturity.slice(0, 4) : null };
    FACETS.filter((c) => r[c]).forEach((c) => {
      const key = JSON.stringify([c, String(r[c])]);
      facets.set(key, (facets.get(key) || 0) + delta);
    });
    const combo = cube(row);
    const key = JSON.stringify(combo);
    cubes.set(key, { values: combo, n: (cubes.get(key)?.n || 0) + delta });
  });
  const list = [...facets].map(([key, n]) => {
    const [facet, value] = JSON.parse(key);
    return { facet, value, n };
  }).filter((f) => f.n).sort((a, b) => FACETS.indexOf(a.facet) - FACETS.indexOf(b.facet));
  return { facets: list, cube: [...cubes.values()].filter((c) => c.n) };
}

/** the statements that apply facetTotals: two per facet value, one per cube combination */
const totalStatements = (db, { facets, cube: combos }) => [
  ...facets.flatMap(({ facet, value, n }) => [
    db.prepare(`INSERT INTO facet_all (facet, value, n) SELECT ?, ?, 0
      WHERE NOT EXISTS (SELECT 1 FROM facet_all WHERE facet = ? AND value = ?)`).bind(facet, value, facet, value),
    db.prepare('UPDATE facet_all SET n = n + ? WHERE facet = ? AND value = ?').bind(n, facet, value),
  ]),
  ...combos.map(({ values: v, n }) => db.prepare(`INSERT INTO facet_cube (type, issuer, underlying, currency, venue,
    maturity, maturity_year, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(...v, n)),
];

/** Writes all rows of a file (a known ISIN is updated) in a few batches; the number of new rows. */
async function storeAll(db, rows) {
  const lists = chunks(rows.map((r) => r.isin), LOOKUP);
  const read = await db.batch(lists.map((l) => db.prepare(`SELECT ${OLD_COLUMNS} FROM instruments
    WHERE isin IN (${l.map(() => '?').join(', ')}) ORDER BY id`).bind(...l)));
  const known = new Map();
  read.flatMap((r) => r.results || []).forEach((r) => {
    if (!known.has(r.isin)) known.set(r.isin, r);
  });
  const statements = [];
  const changes = [];
  let inserted = 0;
  rows.forEach((row) => {
    const old = known.get(row.isin);
    if (old) {
      statements.push(
        ftsDelete(db, old),
        db.prepare(`UPDATE instruments SET ${COLUMNS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
          .bind(...values(row), old.id),
        ftsInsert(db, old.id, row),
      );
      const moved = JSON.stringify(cube(old)) !== JSON.stringify(cube(row));
      if (moved) changes.push([old, -1], [row, 1]);
      return;
    }
    inserted += 1;
    // the full-text entry finds the new row's id in the same batch (statements run in order)
    statements.push(
      db.prepare(`INSERT INTO instruments (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`)
        .bind(...values(row)),
      db.prepare(`INSERT INTO instruments_fts (rowid, name, isin, wkn, symbol)
        SELECT MAX(id), ?, ?, ?, ? FROM instruments WHERE isin = ?`)
        .bind(row.name, row.isin, row.wkn ?? null, row.symbol ?? null, row.isin),
    );
    changes.push([row, 1]);
  });
  statements.push(...totalStatements(db, facetTotals(changes)));
  await chunks(statements, BATCH)
    .reduce((prev, part) => prev.then(() => db.batch(part)), Promise.resolve());
  return inserted;
}

/** The ISINs of `rows` the full-text index finds with the file's values (one batch). */
async function indexed(db, rows) {
  const parts = chunks(rows, LOOKUP);
  const read = await db.batch(parts.map((p) => db.prepare(`SELECT isin, name, strike, maturity FROM instruments
    WHERE id IN (SELECT rowid FROM instruments_fts WHERE instruments_fts MATCH ?)`)
    .bind(p.map((r) => `isin:"${r.isin}"`).join(' OR '))));
  const hits = read.flatMap((r) => r.results || []);
  return rows.filter((row) => hits.some((h) => h.isin === row.isin && h.name === row.name
    && (row.strike === undefined || h.strike === row.strike)
    && (row.maturity === undefined || h.maturity === row.maturity))).length;
}

/**
 * POST /api/import/instruments: parse, store, verify (every ISIN in the full-text index with its
 * new values, and the first, middle and last ISIN through the product search).
 */
export async function importInstruments(request, env, by) {
  if (!env.INSTRUMENTS) throw new ApiError(503, 'unavailable', 'the instrument database is not bound');
  const now = new Date();
  const started = Date.now();
  const steps = [];
  let mark = started;
  const step = (name, extra = {}) => {
    const t = Date.now();
    steps.push({ step: name, ms: t - mark, ...extra });
    mark = t;
  };
  const body = await request.text();
  const rows = parseInstruments(body.trim() ? body : sampleInstrumentsCsv(now));
  step('parse');
  const inserted = await storeAll(env.INSTRUMENTS, rows);
  await searchChanged(env); // cached word searches would not show the new rows yet
  step('store');
  const found = await indexed(env.INSTRUMENTS, rows);
  const probes = [...new Set([0, Math.floor(rows.length / 2), rows.length - 1])]
    .map((i) => rows[i].isin);
  const searched = await Promise.all(probes.map(async (isin) => {
    const { body: answer } = await searchInstruments(new URL(`${HOST}/api/instruments/search?q=${isin}`), env);
    return answer.total === 1;
  }));
  const ok = found === rows.length && searched.every(Boolean);
  step('verify', { found, searched: searched.filter(Boolean).length });
  const path = `/dbg-de/produktsuche?q=${rows[0].isin}`;
  const result = {
    ok,
    feed: 'instruments',
    count: rows.length,
    inserted,
    updated: rows.length - inserted,
    isins: rows.map((r) => r.isin),
    path,
    url: `${HOST}${path}`,
    title: `${rows.length} ${rows.length === 1 ? 'Instrument' : 'Instrumente'} (Demo-Feed)`,
    steps,
    totalMs: Date.now() - started,
    by,
    at: now.toISOString(),
  };
  const run = ['instruments', path, result.url, result.title, ok ? 1 : 0, JSON.stringify(steps),
    result.totalMs, result.at, by];
  await env.IMPORTS.prepare(`INSERT INTO runs (feed, path, url, title, ok, steps, total_ms, at, by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...run).run();
  return result;
}
