/* eslint-disable no-console */
/*
 * The showcase's two vendor list files in DBG's format (order 162), built from the public vendor
 * list (tools/workers/dbg-edge/src/import/mds-public.js): <HHMMSS>_367_iproduct.csv (ID,
 * IPRODUCT, SORTORDER) and <HHMMSS>_250_ip_vendorlist.csv (ID_VENDOR, ID_IPRODUCT), ";"
 * separated, Windows-1252. The product and vendor numbers are invented (Testdaten: DBG's own
 * numbers are not public), in an order that does not follow the names; SORTORDER follows the
 * product families A to Z, Real-time before Delayed. Vendors without products are left out, as a
 * vendor file would. The files are dropped through the Import Center's file drop.
 * Usage: node tools/mds/build-files.mjs <out dir> [HHMMSS]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { publicVendors } from '../workers/dbg-edge/src/import/mds-public.js';
import { productAccess } from '../workers/dbg-edge/src/import/vendors.js';

const [dir, time = new Date().toISOString().slice(11, 19).replace(/:/g, '')] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const ACCESS = ['Real-time', 'Delayed', 'Member Connection'];
const rank = (a) => (ACCESS.includes(a) ? ACCESS.indexOf(a) : ACCESS.length);
const hash = (s) => createHash('sha256').update(`testdaten:${s}`).digest('hex');
const vendors = publicVendors().filter((v) => v.products.length);
const names = [...new Set(vendors.flatMap((v) => v.products))];
const sorted = [...names].sort((a, b) => {
  const x = productAccess(a);
  const y = productAccess(b);
  return x.family.localeCompare(y.family, 'en') || rank(x.access) - rank(y.access) || a.localeCompare(b, 'en');
});
const ids = new Map([...names].sort((a, b) => hash(a).localeCompare(hash(b))).map((n, i) => [n, 3001 + i]));
const vendorIds = new Map([...vendors].sort((a, b) => hash(a.url).localeCompare(hash(b.url))).map((v, i) => [v.url, 41001 + i * 7]));
const cp1252 = (text) => {
  const MAP = { '€': 0x80, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '…': 0x85, '™': 0x99 };
  return Buffer.from([...text].map((c) => {
    const code = c.codePointAt(0);
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) return code;
    if (MAP[c]) return MAP[c];
    throw new Error(`"${c}" has no Windows-1252 byte`);
  }));
};
const products = ['ID;IPRODUCT;SORTORDER', ...sorted.map((n, i) => `${ids.get(n)};${n};${i + 1}`)].join('\r\n');
const pairs = ['ID_VENDOR;ID_IPRODUCT', ...vendors.flatMap((v) => v.products.map((p) => `${vendorIds.get(v.url)};${ids.get(p)}`))].join('\r\n');
const a = `${dir}/${time}_367_iproduct.csv`;
const b = `${dir}/${String(Number(time) + 1).padStart(6, '0')}_250_ip_vendorlist.csv`;
writeFileSync(a, cp1252(`${products}\r\n`));
writeFileSync(b, cp1252(`${pairs}\r\n`));
console.log(`${a}: ${sorted.length} products\n${b}: ${vendors.length} vendors, ${pairs.split('\r\n').length - 1} pairs`);
