/**
 * The market data vendor list (order 162) from two files of DBG's Import Center:
 *
 *   plan 367  <time>_367_iproduct.csv       ID, IPRODUCT, SORTORDER   information products
 *   plan 250  <time>_250_ip_vendorlist.csv  ID_VENDOR, ID_IPRODUCT    vendor-product pairs
 *
 * Each file replaces its list as a whole; one bad row refuses it (nothing is written). The
 * vendor file carries numbers only; DBG has sent no vendor master file. A vendor number gets a
 * name (and address) from the public vendor pages of Market Data + Services when its set of
 * product names equals the set of exactly one public vendor, and no other vendor number has that
 * set too; otherwise it keeps its number and the reason. Pure functions; the D1 store is in
 * vendor-store.js. Tests: test/dbg-edge-vendors.test.mjs.
 */
import { ApiError } from '../api/errors.js';

const refuse = (message) => new ApiError(400, 'refused', message);
// up to 15 digits: every value stays a safe integer (DBG's SORTORDER has up to 14, IDs up to 9)
const num = (v) => (/^\d{1,15}$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : null);

/** { family, access }: the part after the last slash says how a product is delivered */
export function productAccess(name) {
  const at = String(name).lastIndexOf('/');
  if (at < 1 || at === name.length - 1) return { family: String(name), access: null };
  return { family: name.slice(0, at).trim(), access: name.slice(at + 1).trim() };
}

/** plan 367 rows (mapped: id, name, sort) -> [{ id, name, sort, family, access }] */
export function productsFromRows(rows) {
  const seen = new Set();
  return (rows || []).map((r, i) => {
    const at = `row ${i + 2}`;
    const id = num(r.id);
    if (id === null) throw refuse(`${at}: ID "${r.id ?? ''}" is no number`);
    if (seen.has(id)) throw refuse(`${at}: ID ${id} is there twice`);
    seen.add(id);
    const name = String(r.name ?? '').trim();
    if (!name) throw refuse(`${at}: IPRODUCT is empty`);
    const sortText = String(r.sort ?? '').trim();
    const sort = sortText === '' ? null : num(sortText);
    if (sortText !== '' && sort === null) throw refuse(`${at}: SORTORDER "${sortText}" is no number`);
    return {
      id, name, sort, ...productAccess(name),
    };
  });
}

/** plan 250 rows (mapped: vendor, product) -> [{ vendor, product }], each pair once, sorted */
export function pairsFromRows(rows) {
  const out = new Map();
  (rows || []).forEach((r, i) => {
    const vendor = num(r.vendor);
    const product = num(r.product);
    if (vendor === null) throw refuse(`row ${i + 2}: ID_VENDOR "${r.vendor ?? ''}" is no number`);
    if (product === null) throw refuse(`row ${i + 2}: ID_IPRODUCT "${r.product ?? ''}" is no number`);
    out.set(`${vendor}:${product}`, { vendor, product });
  });
  return [...out.values()].sort((a, b) => a.vendor - b.vendor || a.product - b.product);
}

const setKey = (names) => [...new Set(names.map((n) => String(n).trim()))].sort().join('\u0001');

/**
 * Map vendor number -> { name, public, match, reason }; match is exact, ambiguous (several
 * public vendors have the set), shared (several numbers have one public vendor's set), none,
 * unknown-product (the pairs name a product the product file lacks) or empty
 */
export function matchVendors(pairs, products, publicVendors = []) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const sets = new Map();
  pairs.forEach(({ vendor, product }) => {
    if (!sets.has(vendor)) sets.set(vendor, []);
    sets.get(vendor).push(product);
  });
  const publicBySet = new Map();
  publicVendors.forEach((v) => {
    const k = setKey(v.products || []);
    if (!publicBySet.has(k)) publicBySet.set(k, []);
    publicBySet.get(k).push(v);
  });
  const keys = new Map();
  const result = new Map();
  sets.forEach((ids, vendor) => {
    const unknown = ids.filter((id) => !byId.has(id));
    if (unknown.length) {
      result.set(vendor, {
        name: null, public: null, match: 'unknown-product', reason: `the product file has no product ${unknown.join(', ')}`,
      });
      return;
    }
    const k = setKey(ids.map((id) => byId.get(id).name));
    keys.set(vendor, k);
    const hits = publicBySet.get(k) || [];
    if (!hits.length) {
      result.set(vendor, {
        name: null, public: null, match: 'none', reason: `no public vendor has these ${ids.length} products`,
      });
    } else if (hits.length > 1) {
      result.set(vendor, {
        name: null,
        public: null,
        match: 'ambiguous',
        reason: `${hits.length} public vendors have these products: ${hits.map((h) => h.name).join(', ')}`,
      });
    } else {
      result.set(vendor, {
        name: hits[0].name, public: hits[0], match: 'exact', reason: null,
      });
    }
  });
  // one public vendor's set held by several numbers: none of them gets the name
  const claims = new Map();
  result.forEach((m, vendor) => {
    if (m.match !== 'exact') return;
    const k = keys.get(vendor);
    if (!claims.has(k)) claims.set(k, []);
    claims.get(k).push(vendor);
  });
  claims.forEach((vendors) => {
    if (vendors.length < 2) return;
    const { name } = result.get(vendors[0]);
    vendors.forEach((v) => result.set(v, {
      name: null,
      public: null,
      match: 'shared',
      reason: `vendor numbers ${vendors.join(', ')} have the products of ${name}`,
    }));
  });
  return result;
}

const SPELL = {
  ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', Ä: 'ae', Ö: 'oe', Ü: 'ue',
};

/** URL part of a vendor's detail page: its name in lower case with dashes, then its number */
export function vendorSlug(name, id) {
  if (!name) return `vendor-${id}`;
  const s = String(name).replace(/[äöüßÄÖÜ]/g, (c) => SPELL[c]).normalize('NFKD').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `${s || 'vendor'}-${id}`;
}

const sortName = (v) => (v.name || `￿${String(v.id).padStart(12, '0')}`).toLocaleLowerCase('de');

/**
 * The list as the API answers it: products in the file's order with their vendor counts, vendors
 * A to Z (named first, numbered after them), each with its products and, when matched, the
 * public vendor's address
 */
export function vendorDirectory({ products = [], pairs = [], publicVendors = [] }) {
  const matched = matchVendors(pairs, products, publicVendors);
  const counts = new Map();
  const ofVendor = new Map();
  pairs.forEach(({ vendor, product }) => {
    counts.set(product, (counts.get(product) || 0) + 1);
    if (!ofVendor.has(vendor)) ofVendor.set(vendor, []);
    ofVendor.get(vendor).push(product);
  });
  const list = [...products].sort((a, b) => (a.sort ?? 1e12) - (b.sort ?? 1e12) || a.id - b.id)
    .map((p) => ({ ...p, vendors: counts.get(p.id) || 0 }));
  const vendors = [...ofVendor.entries()].map(([id, ids]) => {
    const m = matched.get(id);
    const pub = m.public || {};
    return {
      id,
      name: m.name,
      slug: vendorSlug(m.name, id),
      match: m.match,
      reason: m.reason,
      street: pub.street || null,
      city: pub.city || null,
      country: pub.country || null,
      source: pub.url || null,
      products: ids,
    };
  }).sort((a, b) => sortName(a).localeCompare(sortName(b), 'de'));
  return {
    products: list,
    vendors,
    counts: {
      vendors: vendors.length,
      named: vendors.filter((v) => v.name).length,
      products: products.length,
      pairs: pairs.length,
    },
  };
}
