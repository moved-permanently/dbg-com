/**
 * The showcase's vendor list files in DBG's format (orders 162 and 198), built from the public
 * vendor list (mds-public.js), not from any DBG file: <HHMMSS>_367_iproduct.csv (ID, IPRODUCT,
 * SORTORDER), <HHMMSS+1>_250_ip_vendorlist.csv (ID_VENDOR, ID_IPRODUCT) and the vendor master
 * <HHMMSS>_187_vendor.csv (ID, ID_P_CONTRACT, NAME, URL, STRASSE_POSTFACH, PLZ_ORT, PLZ_LAND,
 * PHONE, FAX; showcaseMasterFile), ";" separated, Windows-1252. The product and vendor numbers
 * are invented (Testdaten: DBG's numbers are not
 * public), the same every time and not in the names' order; SORTORDER follows the product
 * families A to Z, Real-time before Delayed. Vendors without products are left out, as a vendor
 * file would; the master lists every public vendor (one without products too), with the 250
 * file's vendor numbers, invented contract numbers (some vendors on two contracts, some contracts
 * shared), names and addresses of the public vendor pages, URL, PHONE and FAX empty, and a name
 * ending in a blank now and then, as DBG's file has. GET /api/import/sample/vendor-products,
 * vendor-pairs and vendor-master hand them out for the file drop; tools/mds/build-files.mjs
 * writes them to disk.
 * Tests: test/dbg-edge-showcase-files.test.mjs.
 */
import { productAccess } from './vendors.js';

const ACCESS = ['Real-time', 'Delayed', 'Member Connection'];
const rank = (a) => (ACCESS.includes(a) ? ACCESS.indexOf(a) : ACCESS.length);
// FNV-1a: a fixed order that does not follow the names
const fnv = (s) => {
  let h = 0x811c9dc5;
  [...`testdaten:${s}`].forEach((c) => { h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; }); // eslint-disable-line no-bitwise
  return h;
};
const SPECIAL = {
  '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99,
};
const cp1252 = (text) => Uint8Array.from([...text].map((c) => {
  const code = c.codePointAt(0);
  if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) return code;
  if (SPECIAL[c]) return SPECIAL[c];
  throw new Error(`"${c}" has no Windows-1252 byte`);
}));

const checkTime = (time) => {
  if (!/^\d{6}$/.test(String(time)) || Number(time) >= 235959) throw new Error('time must be HHMMSS before 23:59:59');
};

/**
 * url -> invented vendor number: the vendors with products as the 250 file numbers them (41001,
 * 41008, …), the vendors without products after them in the same steps (order 198)
 */
function vendorNumbers(vendors) {
  const all = vendors || [];
  const byFnv = (a, b) => fnv(a.url) - fnv(b.url);
  const withProducts = all.filter((v) => v.products?.length).sort(byFnv);
  const without = all.filter((v) => !v.products?.length).sort(byFnv);
  return new Map([...withProducts, ...without].map((v, i) => [v.url, 41001 + i * 7]));
}

const field = (v) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * the vendor master (plan 187, order 198) for the given time (HHMMSS): { name, bytes }. One row
 * per vendor and contract: each vendor has its own contract (5101, 5104, …); every fifth also a
 * second one, every seventh shares the contract of the vendor before it instead
 */
export function showcaseMasterFile(vendors, time) {
  checkTime(time);
  const numbers = vendorNumbers(vendors);
  const order = [...(vendors || [])].sort((a, b) => fnv(`contract:${a.url}`) - fnv(`contract:${b.url}`));
  const lines = ['ID;ID_P_CONTRACT;NAME;URL;STRASSE_POSTFACH;PLZ_ORT;PLZ_LAND;PHONE;FAX'];
  let last = null;
  order.forEach((v, i) => {
    const own = 5101 + i * 3;
    const contracts = i % 7 === 6 && last ? [last] : [own];
    if (i % 5 === 4) contracts.push(5901 + i * 3);
    [last] = contracts;
    contracts.forEach((c, k) => {
      // now and then a name ending in a blank, as DBG's file has (the target trims it)
      const name = i % 9 === 3 && k === 0 ? `${v.name} ` : v.name;
      lines.push([numbers.get(v.url), c, name, '', v.street || '', v.city || '', v.country || '', '', ''].map((x) => field(String(x))).join(';'));
    });
  });
  return { name: `${time}_187_vendor.csv`, bytes: cp1252(`${lines.join('\r\n')}\r\n`) };
}

/** { products: { name, bytes }, pairs: { name, bytes } } for the given time (HHMMSS) */
export function showcaseVendorFiles(vendors, time) {
  checkTime(time);
  const list = (vendors || []).filter((v) => v.products?.length);
  const names = [...new Set(list.flatMap((v) => v.products))];
  const sorted = [...names].sort((a, b) => {
    const x = productAccess(a);
    const y = productAccess(b);
    return x.family.localeCompare(y.family, 'en') || rank(x.access) - rank(y.access) || a.localeCompare(b, 'en');
  });
  const ids = new Map([...names].sort((a, b) => fnv(a) - fnv(b)).map((n, i) => [n, 3001 + i]));
  const vendorIds = vendorNumbers(vendors);
  const products = ['ID;IPRODUCT;SORTORDER', ...sorted.map((n, i) => `${ids.get(n)};${n};${i + 1}`)];
  const pairs = ['ID_VENDOR;ID_IPRODUCT', ...list.flatMap((v) => v.products.map((p) => `${vendorIds.get(v.url)};${ids.get(p)}`))];
  const next = String(Number(time) + 1).padStart(6, '0');
  return {
    products: { name: `${time}_367_iproduct.csv`, bytes: cp1252(`${products.join('\r\n')}\r\n`) },
    pairs: { name: `${next}_250_ip_vendorlist.csv`, bytes: cp1252(`${pairs.join('\r\n')}\r\n`) },
  };
}
