/**
 * The vendor list's store and API (order 162). Two import plan targets write D1 (IMPORTS):
 *
 *   md-products  plan 367, mapping ID=id; IPRODUCT=name; SORTORDER=sort   -> md_products
 *   md-vendors   plan 250, mapping ID_VENDOR=vendor; ID_IPRODUCT=product  -> md_pairs
 *   md-vendor-master  plan 187 (order 198), mapping ID=id; ID_P_CONTRACT=contract; NAME=name;
 *                URL=url; STRASSE_POSTFACH=street; PLZ_ORT=city; PLZ_LAND=country; PHONE=phone;
 *                FAX=fax  -> md_master (one row per vendor) and md_contracts (vendor, contract)
 *
 * Each file replaces its table in one batch, after the whole file was read and checked
 * (vendors.js); md_files keeps which file filled it when. GET /api/vendors answers the list as
 * vendorDirectory builds it (names from the vendor master, else from the public vendor pages,
 * mds-public.js), GET /api/vendors/{id} one vendor with its products and contracts.
 * Tests: test/dbg-edge-vendor-store.test.mjs.
 */
import { ApiError } from '../api/http.js';
import {
  productsFromRows, pairsFromRows, masterFromRows, vendorDirectory,
} from './vendors.js';
import { publicVendors, READ, SOURCE } from './mds-public.js';
import { vendorProductsTitle, vendorPairsTitle, vendorMasterTitle } from './run-titles.js';

const TABLES = [
  'CREATE TABLE IF NOT EXISTS md_products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, sort INTEGER)',
  'CREATE TABLE IF NOT EXISTS md_pairs (vendor INTEGER NOT NULL, product INTEGER NOT NULL, PRIMARY KEY (vendor, product))',
  'CREATE TABLE IF NOT EXISTS md_files (plan TEXT PRIMARY KEY, number INTEGER, file TEXT, at TEXT, rows INTEGER)',
  // order 198: the vendor master (plan 187)
  'CREATE TABLE IF NOT EXISTS md_master (id INTEGER PRIMARY KEY, name TEXT NOT NULL, url TEXT, street TEXT, city TEXT, country TEXT, phone TEXT, fax TEXT)',
  'CREATE TABLE IF NOT EXISTS md_contracts (vendor INTEGER NOT NULL, contract INTEGER NOT NULL, PRIMARY KEY (vendor, contract))',
];
const ready = new WeakSet();
export async function ensureVendorTables(db) {
  if (ready.has(db)) return;
  await db.batch(TABLES.map((sql) => db.prepare(sql)));
  ready.add(db);
}

const LIST_EN = '/dbg-en/markets-services/ps-market-data/vendorlist';
const chunks = (list, n) => Array.from(
  { length: Math.ceil(list.length / n) },
  (_, i) => list.slice(i * n, i * n + n),
);
const diff = (before, after, key, same) => {
  const old = new Map(before.map((r) => [key(r), r]));
  const now = new Map(after.map((r) => [key(r), r]));
  return {
    checked: after.length,
    added: [...now.keys()].filter((k) => !old.has(k)).length,
    changed: [...now.keys()].filter((k) => old.has(k) && !same(old.get(k), now.get(k))).length,
    removed: [...old.keys()].filter((k) => !now.has(k)).length,
  };
};

async function replace(env, {
  plan, files, table, columns, rows, per,
}) {
  const db = env.IMPORTS;
  const at = new Date().toISOString();
  const statements = [db.prepare(`DELETE FROM ${table}`)];
  chunks(rows, per).forEach((part) => statements.push(db.prepare(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${part.map(() => `(${columns.map(() => '?').join(', ')})`).join(', ')}`,
  ).bind(...part.flatMap((r) => columns.map((c) => r[c] ?? null)))));
  statements.push(db.prepare(`INSERT INTO md_files (plan, number, file, at, rows) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(plan) DO UPDATE SET number = excluded.number, file = excluded.file, at = excluded.at, rows = excluded.rows`)
    .bind(table, plan.number ?? null, files[0]?.name || null, at, rows.length));
  await db.batch(statements);
}

/** target md-products (plan 367): the information products */
export async function writeProducts(env, { rows, files, plan }) {
  const products = productsFromRows(rows);
  await ensureVendorTables(env.IMPORTS);
  const { results: before } = await env.IMPORTS.prepare('SELECT id, name, sort FROM md_products').bind().all();
  const same = (a, b) => a.name === b.name && (a.sort ?? null) === (b.sort ?? null);
  const summary = diff(before, products, (r) => r.id, same);
  await replace(env, {
    plan, files, table: 'md_products', columns: ['id', 'name', 'sort'], rows: products, per: 30,
  });
  return {
    ok: true, summary, title: vendorProductsTitle(products.length), path: LIST_EN,
  };
}

/** target md-vendors (plan 250): which vendor number has which product */
export async function writePairs(env, { rows, files, plan }) {
  const pairs = pairsFromRows(rows);
  await ensureVendorTables(env.IMPORTS);
  const { results: before } = await env.IMPORTS.prepare('SELECT vendor, product FROM md_pairs').bind().all();
  const summary = diff(before, pairs, (r) => `${r.vendor}:${r.product}`, () => true);
  await replace(env, {
    plan, files, table: 'md_pairs', columns: ['vendor', 'product'], rows: pairs, per: 45,
  });
  const vendors = new Set(pairs.map((p) => p.vendor)).size;
  return {
    ok: true, summary, title: vendorPairsTitle(vendors, pairs.length), path: LIST_EN,
  };
}

const MASTER_COLUMNS = ['id', 'name', 'url', 'street', 'city', 'country', 'phone', 'fax'];

/**
 * target md-vendor-master (plan 187, order 198): one vendor per ID with its contracts. The
 * file replaces md_master and md_contracts in one batch; the summary counts vendors (a vendor is
 * changed when a field or its contracts differ)
 */
export async function writeMaster(env, { rows, files, plan }) {
  const master = masterFromRows(rows);
  const db = env.IMPORTS;
  await ensureVendorTables(db);
  const [m, c] = await db.batch([
    db.prepare(`SELECT ${MASTER_COLUMNS.join(', ')} FROM md_master`),
    db.prepare('SELECT vendor, contract FROM md_contracts ORDER BY vendor, contract'),
  ]);
  const old = new Map((m.results || []).map((r) => [r.id, { ...r, contracts: [] }]));
  (c.results || []).forEach((r) => old.get(r.vendor)?.contracts.push(r.contract));
  const same = (a, b) => MASTER_COLUMNS.every((k) => (a[k] ?? null) === (b[k] ?? null))
    && a.contracts.join(',') === b.contracts.join(',');
  const summary = diff([...old.values()], master, (r) => r.id, same);
  const contracts = master
    .flatMap((v) => v.contracts.map((contract) => ({ vendor: v.id, contract })));
  const at = new Date().toISOString();
  const statements = [db.prepare('DELETE FROM md_master'), db.prepare('DELETE FROM md_contracts')];
  chunks(master, 12).forEach((part) => statements.push(db.prepare(
    `INSERT INTO md_master (${MASTER_COLUMNS.join(', ')}) VALUES ${part.map(() => `(${MASTER_COLUMNS.map(() => '?').join(', ')})`).join(', ')}`,
  ).bind(...part.flatMap((r) => MASTER_COLUMNS.map((k) => r[k] ?? null)))));
  chunks(contracts, 45).forEach((part) => statements.push(db.prepare(
    `INSERT INTO md_contracts (vendor, contract) VALUES ${part.map(() => '(?, ?)').join(', ')}`,
  ).bind(...part.flatMap((r) => [r.vendor, r.contract]))));
  statements.push(db.prepare(`INSERT INTO md_files (plan, number, file, at, rows) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(plan) DO UPDATE SET number = excluded.number, file = excluded.file, at = excluded.at, rows = excluded.rows`)
    .bind('md_master', plan.number ?? null, files[0]?.name || null, at, rows.length));
  await db.batch(statements);
  const contractCount = new Set(contracts.map((x) => x.contract)).size;
  return {
    ok: true, summary, title: vendorMasterTitle(master.length, contractCount), path: LIST_EN,
  };
}

async function directory(env) {
  if (!env.IMPORTS) throw new ApiError(503, 'unavailable', 'the vendor list is not set up');
  await ensureVendorTables(env.IMPORTS);
  const [p, v, f, m, c] = await env.IMPORTS.batch([
    env.IMPORTS.prepare('SELECT id, name, sort FROM md_products'),
    env.IMPORTS.prepare('SELECT vendor, product FROM md_pairs'),
    env.IMPORTS.prepare('SELECT plan, number, file, at, rows FROM md_files ORDER BY plan'),
    env.IMPORTS.prepare(`SELECT ${MASTER_COLUMNS.join(', ')} FROM md_master ORDER BY id`),
    env.IMPORTS.prepare('SELECT vendor, contract FROM md_contracts ORDER BY vendor, contract'),
  ]);
  const contractsOf = new Map();
  (c.results || []).forEach((r) => {
    if (!contractsOf.has(r.vendor)) contractsOf.set(r.vendor, []);
    contractsOf.get(r.vendor).push(r.contract);
  });
  const master = (m.results || []).map((r) => ({ ...r, contracts: contractsOf.get(r.id) || [] }));
  const products = productsFromRows((p.results || []).map((r) => ({ id: String(r.id), name: r.name, sort: r.sort === null ? '' : String(r.sort) })));
  const pairs = pairsFromRows((v.results || [])
    .map((r) => ({ vendor: String(r.vendor), product: String(r.product) })));
  const files = (f.results || []).map((r) => ({
    plan: r.number, table: r.plan, file: r.file, at: r.at, rows: r.rows,
  }));
  return {
    dir: vendorDirectory({
      products, pairs, publicVendors: publicVendors(), master,
    }),
    files,
  };
}

const meta = (files) => ({
  source: 'DBG Import Center, plans 367 (information products), 250 (vendor products) and 187 (vendor master); a vendor number the master lacks is named from the public vendor list of Market Data + Services when its products match',
  asOf: files.map((x) => x.at).sort().pop() || null,
  delayMinutes: null,
  mock: false,
});
const sources = (files) => ({ names: { source: SOURCE, read: READ }, files });

/** GET /api/vendors */
export async function vendorsApi(env) {
  const { dir, files } = await directory(env);
  return {
    body: {
      counts: dir.counts, products: dir.products, vendors: dir.vendors, sources: sources(files),
    },
    meta: meta(files),
    maxAge: 60,
  };
}

/** GET /api/vendors/{id}: one vendor number, its products by name */
export async function vendorApi(id, env) {
  const { dir, files } = await directory(env);
  const vendor = dir.vendors.find((x) => String(x.id) === String(id) || x.slug === id);
  if (!vendor) throw new ApiError(404, 'not-found', `no vendor ${id} in the vendor list`);
  const byId = new Map(dir.products.map((p) => [p.id, p]));
  return {
    body: {
      ...vendor,
      products: vendor.products.map((pid) => {
        const p = byId.get(pid);
        return {
          id: pid, name: p?.name ?? null, family: p?.family ?? null, access: p?.access ?? null,
        };
      }),
      sources: sources(files),
    },
    meta: meta(files),
    maxAge: 60,
  };
}
