/* eslint-disable no-console */
/*
 * The public vendor list of Market Data + Services (order 162): every vendor's detail page
 * (name, street, city, country, its information products), read from
 * https://www.mds.deutsche-boerse.com/mds-en/real-time-data/vendorlist one page at a time, at
 * least 2.5 s apart, with a normal browser user agent; stops on the first 403 or 429 and writes
 * nothing then. The result is the public reference the vendor matcher names vendor numbers from
 * (tools/workers/dbg-edge/src/import/mds-public.js) and the source of the showcase's two files
 * in DBG's format (build-files.mjs).
 * Usage: node tools/mds/public-vendors.mjs <out.json>
 */
import { writeFileSync } from 'node:fs';

const BASE = 'https://www.mds.deutsche-boerse.com';
const LIST = `${BASE}/mds-en/real-time-data/vendorlist`;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const sleep = () => new Promise((r) => { setTimeout(r, 2500); });
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
  .replace(/\s+/g, ' ')
  .trim();
let requests = 0;
async function get(url) {
  if (requests) await sleep();
  requests += 1;
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (r.status === 403 || r.status === 429) throw new Error(`STOP ${r.status} ${url}`);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}
const detailLinks = (html) => [...html.matchAll(/href="(\/mds-en\/real-time-data\/vendorlist\/[^"#?]+)"/g)].map((m) => m[1]);

const first = await get(LIST);
const action = `${BASE}/search/mds-en/real-time-data/vendorlist/1331380`;
const state0 = /name="state" type="hidden" value="([^"]+)"/.exec(first)[1];
const all = await get(`${action}?${new URLSearchParams({ state: state0, hitsPerPage: '50' })}`);
const total = Number(/(\d+) results/.exec(all)[1]);
const links = new Set(detailLinks(all));
let page = all;
for (let n = 1; links.size < total && n < 10; n += 1) {
  const state = /name="state" type="hidden" value="([^"]+)"/.exec(page)[1];
  // eslint-disable-next-line no-await-in-loop
  page = await get(`${action}?${new URLSearchParams({ state, hitsPerPage: '50', pageNum: String(n) })}`);
  detailLinks(page).forEach((l) => links.add(l));
}
console.log(`${total} results, ${links.size} detail pages`);
const vendors = [];
for (const path of [...links].sort()) {
  // eslint-disable-next-line no-await-in-loop
  const html = await get(`${BASE}${path}`);
  const name = decode((/<h1 class="title"\s*>([\s\S]*?)<\/h1>/.exec(html) || [])[1] || '');
  const info = Object.fromEntries([...((/<dl class="vendor-info">([\s\S]*?)<\/dl>/.exec(html) || [])[1] || '')
    .matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map((m) => [decode(m[1]).toLowerCase(), decode(m[2].replace(/<br\s*\/?>/g, ', '))]));
  const products = [...((/<ul class="list-vendor-products">([\s\S]*?)<\/ul>/.exec(html) || [])[1] || '')
    .matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => decode(m[1].replace(/<[^>]+>/g, '')));
  vendors.push({
    name,
    street: info.street || null,
    city: info.city || null,
    country: info.country || null,
    products,
    url: `${BASE}${path}`,
  });
  process.stdout.write('.');
}
writeFileSync(process.argv[2], JSON.stringify({
  source: LIST, read: new Date().toISOString(), total, requests, vendors,
}, null, 1));
console.log(`\n${vendors.length} vendors, ${requests} requests`);
