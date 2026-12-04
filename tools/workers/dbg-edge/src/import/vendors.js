/**
 * The market data vendor list (order 162) from two files of DBG's Import Center:
 *
 *   plan 367  <time>_367_iproduct.csv       ID, IPRODUCT, SORTORDER   information products
 *   plan 250  <time>_250_ip_vendorlist.csv  ID_VENDOR, ID_IPRODUCT    vendor-product pairs
 *
 *   plan 187  <time>_187_vendor.csv          ID, ID_P_CONTRACT, NAME, URL, STRASSE_POSTFACH,
 *                                     PLZ_ORT, PLZ_LAND, PHONE, FAX   the vendor master (198)
 *
 * Each file replaces its list as a whole; one bad row refuses it (nothing is written). A vendor
 * number takes its name and address from the vendor master (plan 187). A number the master lacks
 * gets a name (and address) from the public vendor pages of Market Data + Services when its set
 * of product names equals the set of exactly one public vendor, and no other vendor number has
 * that set too; otherwise it keeps its number and the reason. Pure functions; the D1 store is in
 * vendor-store.js. Tests: test/dbg-edge-vendors.test.mjs, test/dbg-edge-vendor-master.test.mjs.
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

const text = (v) => String(v ?? '').trim();
const MASTER_SAME = [['name', 'NAME'], ['street', 'STRASSE_POSTFACH'], ['city', 'PLZ_ORT'], ['country', 'PLZ_LAND']];

/**
 * plan 187 rows (mapped: id, contract, name, url, street, city, country, phone, fax) ->
 * [{ id, name, url, street, city, country, phone, fax, contracts: [numbers] }], one vendor per ID
 * (by ID), its contracts sorted. One row per vendor and contract: an ID comes once per contract,
 * a contract may belong to several vendors. Every text field is trimmed; an empty one is null.
 * Refused, naming the row: an ID or contract that is no number, an empty name, a pair that
 * repeats, rows of one ID that differ in name or address (URL, phone and fax: the first given)
 */
export function masterFromRows(rows) {
  const byId = new Map();
  const pairs = new Set();
  (rows || []).forEach((r, i) => {
    const at = `row ${i + 2}`;
    const id = num(r.id);
    if (id === null) throw refuse(`${at}: ID "${r.id ?? ''}" is no number`);
    const contract = num(r.contract);
    if (contract === null) throw refuse(`${at}: ID_P_CONTRACT "${r.contract ?? ''}" is no number`);
    const v = {
      name: text(r.name),
      url: text(r.url),
      street: text(r.street),
      city: text(r.city),
      country: text(r.country),
      phone: text(r.phone),
      fax: text(r.fax),
    };
    if (!v.name) throw refuse(`${at}: NAME is empty`);
    const key = `${id}:${contract}`;
    if (pairs.has(key)) throw refuse(`${at}: ID ${id} with contract ${contract} is there twice`);
    pairs.add(key);
    const seen = byId.get(id);
    if (!seen) {
      byId.set(id, { ...v, row: i + 2, contracts: [contract] });
      return;
    }
    const field = MASTER_SAME.find(([k]) => seen[k] !== v[k]);
    if (field) throw refuse(`${at}: ID ${id} has another ${field[1]} than row ${seen.row}`);
    ['url', 'phone', 'fax'].forEach((k) => { if (!seen[k] && v[k]) seen[k] = v[k]; });
    seen.contracts.push(contract);
  });
  return [...byId.entries()].sort((a, b) => a[0] - b[0]).map(([id, v]) => ({
    id,
    name: v.name,
    url: v.url || null,
    street: v.street || null,
    city: v.city || null,
    country: v.country || null,
    phone: v.phone || null,
    fax: v.fax || null,
    contracts: [...v.contracts].sort((a, b) => a - b),
  }));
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
 * A to Z (named first, numbered after them), each with its products and contracts. The name and
 * address come from the vendor master (nameSource master); for a number the master lacks, from
 * the public vendor its products match (public), else none (the number and the reason). A vendor
 * of the master without products is listed without products, as the public vendor list does.
 */
export function vendorDirectory({
  products = [], pairs = [], publicVendors = [], master = [],
}) {
  const matched = matchVendors(pairs, products, publicVendors);
  const masterById = new Map(master.map((m) => [m.id, m]));
  const counts = new Map();
  const ofVendor = new Map();
  pairs.forEach(({ vendor, product }) => {
    counts.set(product, (counts.get(product) || 0) + 1);
    if (!ofVendor.has(vendor)) ofVendor.set(vendor, []);
    ofVendor.get(vendor).push(product);
  });
  master.forEach((m) => { if (!ofVendor.has(m.id)) ofVendor.set(m.id, []); });
  const list = [...products].sort((a, b) => (a.sort ?? 1e12) - (b.sort ?? 1e12) || a.id - b.id)
    .map((p) => ({ ...p, vendors: counts.get(p.id) || 0 }));
  const vendors = [...ofVendor.entries()].map(([id, ids]) => {
    const own = masterById.get(id);
    const m = matched.get(id) || {
      name: null, public: null, match: 'empty', reason: 'no products in the vendor file',
    };
    const pub = m.public || {};
    const from = own || pub;
    const name = own ? own.name : m.name;
    let nameSource = 'none';
    if (own) nameSource = 'master';
    else if (m.name) nameSource = 'public';
    return {
      id,
      name,
      nameSource,
      slug: vendorSlug(name, id),
      match: m.match,
      reason: own ? null : m.reason,
      street: from.street || null,
      city: from.city || null,
      country: from.country || null,
      url: own?.url || null,
      phone: own?.phone || null,
      fax: own?.fax || null,
      source: pub.url || null,
      contracts: own ? own.contracts : [],
      products: ids,
    };
  }).sort((a, b) => sortName(a).localeCompare(sortName(b), 'de'));
  return {
    products: list,
    vendors,
    counts: {
      vendors: vendors.length,
      named: vendors.filter((v) => v.name).length,
      fromMaster: vendors.filter((v) => v.nameSource === 'master').length,
      fromPublic: vendors.filter((v) => v.nameSource === 'public').length,
      products: products.length,
      pairs: pairs.length,
      contracts: new Set(master.flatMap((m) => m.contracts)).size,
    },
  };
}
