/**
 * The showcase's two vendor list files in DBG's format (order 162), built from the public vendor
 * list (mds-public.js), not from any DBG file: <HHMMSS>_367_iproduct.csv (ID, IPRODUCT,
 * SORTORDER) and <HHMMSS+1>_250_ip_vendorlist.csv (ID_VENDOR, ID_IPRODUCT), ";" separated,
 * Windows-1252. The product and vendor numbers are invented (Testdaten: DBG's numbers are not
 * public), the same every time and not in the names' order; SORTORDER follows the product
 * families A to Z, Real-time before Delayed. Vendors without products are left out, as a vendor
 * file would. GET /api/import/sample/vendor-products and vendor-pairs hand them out for the file
 * drop; tools/mds/build-files.mjs writes them to disk.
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

/** { products: { name, bytes }, pairs: { name, bytes } } for the given time (HHMMSS) */
// eslint-disable-next-line import/prefer-default-export
export function showcaseVendorFiles(vendors, time) {
  if (!/^\d{6}$/.test(String(time)) || Number(time) >= 235959) throw new Error('time must be HHMMSS before 23:59:59');
  const list = (vendors || []).filter((v) => v.products?.length);
  const names = [...new Set(list.flatMap((v) => v.products))];
  const sorted = [...names].sort((a, b) => {
    const x = productAccess(a);
    const y = productAccess(b);
    return x.family.localeCompare(y.family, 'en') || rank(x.access) - rank(y.access) || a.localeCompare(b, 'en');
  });
  const ids = new Map([...names].sort((a, b) => fnv(a) - fnv(b)).map((n, i) => [n, 3001 + i]));
  const vendorOrder = [...list].sort((a, b) => fnv(a.url) - fnv(b.url));
  const vendorIds = new Map(vendorOrder.map((v, i) => [v.url, 41001 + i * 7]));
  const products = ['ID;IPRODUCT;SORTORDER', ...sorted.map((n, i) => `${ids.get(n)};${n};${i + 1}`)];
  const pairs = ['ID_VENDOR;ID_IPRODUCT', ...list.flatMap((v) => v.products.map((p) => `${vendorIds.get(v.url)};${ids.get(p)}`))];
  const next = String(Number(time) + 1).padStart(6, '0');
  return {
    products: { name: `${time}_367_iproduct.csv`, bytes: cp1252(`${products.join('\r\n')}\r\n`) },
    pairs: { name: `${next}_250_ip_vendorlist.csv`, bytes: cp1252(`${pairs.join('\r\n')}\r\n`) },
  };
}
