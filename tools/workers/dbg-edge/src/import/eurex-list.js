/**
 * The Eurex product list plan's target, eurex-products (order 161): www.eurex.com's public
 * productlist.csv (linked as "Export" on /ex-en/markets/productSearch; its path changes with the
 * file; about 3,060 products, ';', UTF-8 with BOM, CRLF, 45 columns) into the product search's
 * Eurex rows (INSTRUMENTS, venue Eurex, synthetic 0), which the search database's build first
 * took from Eurex's reference data API. Those rows are replaced line by line (a line is ISIN and
 * product ID, as the Xetra plan's ISIN and mnemonic): new products added, changed ones updated,
 * those no longer listed removed. The file has no underlying names (only UNDERLYING_ISIN), so a
 * known product keeps its stored underlying; a new one has none.
 *
 * Not the DA sheet /data/eurex-products (order 126): that lists the few futures whose quotes the
 * site shows, with the www page and order book fragment each needs; the CSV has neither.
 *
 * The guard, as the Xetra plan's: a file that would remove or change more than a tenth of the
 * Eurex rows (and more than 50) is refused whole, nothing written. "Change" is counted against
 * the last file this plan accepted (IMPORTS plan_files): the first run has none, and the stored
 * rows came from another source with other names ("Future on DAX INDEX", the file "DAX® Futures"),
 * so on the first run other names and groups are adopted, not counted; removals and other types
 * or currencies count on every run. Tests: test/eurex-list.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { instruments as searchInstruments } from '../api/instruments.js';
import { searchChanged } from '../api/search-cache.js';
import { writeAll, indexed, validIsin } from './instruments.js';
/* eslint-disable import/no-relative-packages -- a relative path the bundler resolves (wrangler) */
import { countText } from '../../../../../scripts/counts.js';
/* eslint-enable import/no-relative-packages */

const HOST = 'https://deutsche-boerse.goeslive.today';
const TYPES = { F: 'Future', O: 'Option' };
const refuse = (message) => new ApiError(400, 'refused', message);
const lineKey = (r) => `${r.isin} ${r.symbol || ''}`;
const FIELDS = ['name', 'type', 'currency', 'segment'];
const titleCase = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

/** the mapped rows as instrument rows; a bad type, ISIN or a line twice refuses the file */
export function eurexRows(rows) {
  const seen = new Set();
  return rows.map((r, i) => {
    const at = `row ${i + 2}`;
    const type = TYPES[String(r.type || '').toUpperCase()];
    if (!type) throw refuse(`${at}: type ${r.type} is neither F nor O`);
    if (!validIsin(r.isin)) throw refuse(`${at}: ${r.isin} is no valid ISIN`);
    const row = {
      isin: r.isin,
      wkn: null,
      symbol: r.symbol,
      name: r.name,
      type,
      issuer: 'Eurex',
      underlying: null,
      currency: r.currency || 'EUR',
      venue: 'Eurex',
      maturity: null,
      strike: null,
      segment: titleCase(r.segment) || null,
      testData: false,
    };
    if (seen.has(lineKey(row))) throw refuse(`${at}: ${row.isin} ${row.symbol} appears twice in the file`);
    seen.add(lineKey(row));
    return row;
  });
}

const fieldsOf = (r) => FIELDS.map((f) => r[f] ?? null);
const same = (a, b) => FIELDS.every((f) => (a[f] ?? null) === (b[f] ?? null));

/**
 * the changes of a file against the stored rows: { added, changed: [[stored, row]], removed,
 * adopted, counted, limit }; counted is what the guard weighs (see the module comment)
 */
export function eurexChanges(file, existing, baseline) {
  const known = new Map();
  const doubled = [];
  existing.forEach((r) => {
    if (known.has(lineKey(r))) doubled.push(r);
    else known.set(lineKey(r), r);
  });
  const listed = new Set(file.map(lineKey));
  const added = file.filter((r) => !known.has(lineKey(r)));
  const changed = file.filter((r) => known.has(lineKey(r)) && !same(known.get(lineKey(r)), r))
    .map((r) => {
      const old = known.get(lineKey(r));
      return [old, { ...r, underlying: old.underlying ?? null }];
    });
  const removed = [...existing.filter((r) => !listed.has(lineKey(r))), ...doubled];
  let counted = removed.length;
  let adopted = 0;
  if (baseline) {
    counted += file.filter((r) => baseline[lineKey(r)]
      && JSON.stringify(baseline[lineKey(r)]) !== JSON.stringify(fieldsOf(r))).length;
  } else {
    changed.forEach(([old, row]) => {
      if (old.type !== row.type || (old.currency ?? null) !== row.currency) counted += 1;
      else adopted += 1;
    });
  }
  return {
    added, changed, removed, adopted, counted, limit: Math.max(50, Math.ceil(existing.length / 10)),
  };
}

const BASELINE = 'CREATE TABLE IF NOT EXISTS plan_files (number INTEGER PRIMARY KEY, accepted_at TEXT NOT NULL, rows TEXT NOT NULL)';

async function readBaseline(env, number) {
  await env.IMPORTS.prepare(BASELINE).bind().run();
  const row = await env.IMPORTS.prepare('SELECT rows FROM plan_files WHERE number = ?').bind(number).first();
  return row ? JSON.parse(row.rows) : null;
}

/** the target's write (plan-targets.js): compare, guard, store, verify */
export async function writeEurexProducts(env, {
  rows: mapped, files, plan, step,
}) {
  if (!env.INSTRUMENTS) throw new ApiError(503, 'unavailable', 'the instrument database is not bound');
  const file = eurexRows(mapped);
  const db = env.INSTRUMENTS;
  const { results: existing } = await db.prepare(`SELECT id, isin, wkn, symbol, name, type, issuer, underlying, currency,
    venue, maturity, segment FROM instruments WHERE venue = 'Eurex' AND synthetic = 0`).bind().all();
  const baseline = await readBaseline(env, plan.number);
  const c = eurexChanges(file, existing, baseline);
  step('compare', {
    added: c.added.length, changed: c.changed.length, removed: c.removed.length, adopted: c.adopted,
  });
  const host = plan.source?.url ? new URL(plan.source.url).host : 'www.eurex.com';
  const summary = {
    checked: file.length,
    added: c.added.length,
    changed: c.changed.length,
    removed: c.removed.length,
    adopted: c.adopted,
    source: `${host}, ${files[0]?.name || 'productlist.csv'}`,
  };
  if (c.counted > c.limit) {
    throw new ApiError(502, 'refused', `the file would remove or change ${c.counted} of ${existing.length} Eurex products `
      + `(at most ${c.limit} per run); nothing was written`);
  }
  await writeAll(db, { inserts: c.added, updates: c.changed, removes: c.removed });
  if (c.added.length + c.changed.length + c.removed.length) await searchChanged(env);
  const accepted = JSON.stringify(Object.fromEntries(file.map((r) => [lineKey(r), fieldsOf(r)])));
  await env.IMPORTS.prepare('INSERT OR REPLACE INTO plan_files (number, accepted_at, rows) VALUES (?, ?, ?)')
    .bind(plan.number, new Date().toISOString(), accepted).run();
  step('store');
  const probe = c.added[0] || c.changed[0]?.[1] || file[0];
  const lines = async (isin) => (await searchInstruments(new URL(`${HOST}/api/instruments/search?q=${isin}`), env))
    .body.items.map(lineKey);
  const found = (await lines(probe.isin)).includes(lineKey(probe));
  const written = [...c.added, ...c.changed.map(([, r]) => r)];
  const inIndex = written.length ? await indexed(db, written) : 0;
  const ok = found && inIndex === written.length;
  step('verify', { found, indexed: inIndex });
  // counts as the (English) monitor writes them (scripts/counts.js, order 168b)
  const n = (v) => countText(v);
  return {
    ok,
    summary,
    path: `/dbg-de/produktsuche?q=${probe.isin}`,
    title: `Eurex-Produktliste (${host}): ${n(file.length)} geprüft, ${n(c.added.length)} neu, `
      + `${n(c.changed.length)} geändert, ${n(c.removed.length)} entfernt`,
  };
}
