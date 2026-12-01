#!/usr/bin/env node
/**
 * Demo readiness check (order 35): one command before the demo on 9 December that says which
 * live parts work. Spaced requests (--gap, default 400 ms), a short timeout each (--timeout,
 * default 10 s); one line per check with OK / WARN / FAIL and its time, a summary, exit code 1
 * on any FAIL. Node 18+ only, no packages.
 *
 *   node tools/smoke/demo-check.mjs
 *   node tools/smoke/demo-check.mjs --group https://deutsche-boerse.goeslive.today --eurex https://eurex.goeslive.today
 *
 * Pages: the demo script itself sits behind the Adobe sign-in, so the list below comes from the
 * repo (docs/api/README.md, the feature pages built for the demo) and from the live demo pages
 * (the A/B and audience links are read from /dbg-de/demo/ab-test and /dbg-de/demo/zielgruppen).
 * Optional: DEMO_CHECK_IMPORT_TOKEN (the import token, from the environment, never on the command
 * line) lets the check read the import monitor's runs; without it the check only sees that the
 * import API is up and protected.
 */
import {
  quoteFreshness, rssCheck, forcedVariant, noindex, summarize, formatLine,
} from './checks.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const G = opt('group', 'https://deutsche-boerse.goeslive.today').replace(/\/$/, '');
const E = opt('eurex', 'https://eurex.goeslive.today').replace(/\/$/, '');
const GAP = Number(opt('gap', 400));
const TIMEOUT = Number(opt('timeout', 10000));
const IMPORT_TOKEN = process.env.DEMO_CHECK_IMPORT_TOKEN || '';

const GROUP_PAGES = [
  ['Group home (DE)', '/dbg-de'],
  ['Group home (EN)', '/dbg-en'],
  ['Market data', '/dbg-de/marktdaten'],
  ['Product search', '/dbg-de/produktsuche'],
  ['Content as API', '/dbg-de/inhalte-als-api'],
  ['Page archive demo', '/dbg-de/demo/seitenarchiv'],
  ['Scheduled publishing demo', '/dbg-de/demo/geplante-veroeffentlichung'],
  ['A/B test demo', '/dbg-de/demo/ab-test'],
  ['Audiences demo', '/dbg-de/demo/zielgruppen'],
  ['Investor relations (EQS frames)', '/dbg-de/investor-relations'],
  ['Company page (DE)', '/dbg-de/ueber-uns/deutsche-boerse-group'],
  ['Company page (EN)', '/dbg-en/about-us/deutsche-boerse-group'],
  ['Feed page (monthly figures)', '/dbg-de/feeds/figures/2026-11'],
];
const EUREX_PAGES = [
  ['Eurex home', '/'],
  ['Eurex markets', '/ex-en/markets'],
  ['Eurex circulars', '/ex-en/find/circulars'],
  ['Eurex news center', '/ex-en/find/news-center'],
];
const DEMO_LINK_PAGES = ['/dbg-de/demo/ab-test', '/dbg-de/demo/zielgruppen'];
const ARCHIVED_PAGE = '/dbg-de/demo/geplante-veroeffentlichung';
const MIN_INDEX = { group: 150, eurex: 25 };

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const get = (url, init = {}) => fetch(url, { signal: AbortSignal.timeout(TIMEOUT), ...init });
async function getJson(url, init) {
  const res = await get(url, init);
  const body = await res.json().catch(() => null);
  return { res, body };
}
const ok = (detail) => ({ status: 'OK', detail });
const warn = (detail) => ({ status: 'WARN', detail });
const fail = (detail) => ({ status: 'FAIL', detail });
const fmtNum = (n) => new Intl.NumberFormat('en-GB').format(n);

/* ---------- checks ---------- */

const checks = [];
const add = (name, run) => checks.push({ name, run });

async function page(base, path) {
  const res = await get(`${base}${path}`);
  const html = await res.text();
  const final = new URL(res.url).pathname;
  if (res.status !== 200) return fail(`${res.status} at ${final}`);
  if (!/text\/html/.test(res.headers.get('content-type') || '')) return fail(`not HTML: ${res.headers.get('content-type')}`);
  if (!/<main[\s>]/i.test(html)) return fail('200 but no <main>');
  if (!noindex(res.headers, html)) return fail('200 but no noindex (header or meta)');
  return ok(`200${final !== path ? ` (${final})` : ''}, noindex`);
}
GROUP_PAGES.forEach(([name, path]) => add(`Page: ${name} ${path}`, () => page(G, path)));
EUREX_PAGES.forEach(([name, path]) => add(`Page: ${name} ${new URL(E).host}${path}`, () => page(E, path)));

add('Search: word "siemens" has hits', async () => {
  const { res, body } = await getJson(`${G}/api/instruments/search?q=siemens&limit=5`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  if (!(body.total > 1000) || !body.items?.length) return fail(`total ${body.total}, ${body.items?.length} items`);
  return ok(`${fmtNum(body.total)} hits${body.estimated ? ' (facets estimated)' : ''}, ${body.meta?.tookMs} ms, cache ${res.headers.get('x-search-cache') || '-'}`);
});
add('Search: ISIN DE0007164600 (SAP) found', async () => {
  const { res, body } = await getJson(`${G}/api/instruments/search?q=DE0007164600`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  if (!body.items?.some((i) => i.isin === 'DE0007164600')) return fail(`no item with the ISIN (total ${body.total})`);
  return ok(`${body.total} lines, ${body.items[0].name}`);
});

['FDAX', 'FESX', 'FGBL'].forEach((product) => add(`Eurex futures ${product} quotes`, async () => {
  const { res, body } = await getJson(`${E}/api/market/eurex/futures/${product}`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''} ${body?.message || ''}`);
  const priced = (body.expiries || []).filter((x) => Number.isFinite(x.last) || Number.isFinite(x.settlement));
  if (!priced.length) return fail('no expiry with a price');
  const f = quoteFreshness(body.meta?.asOf, new Date(), { delayMinutes: body.meta?.delayMinutes ?? 15 });
  const front = priced[0];
  const what = `${priced.length} expiries, ${front.expiry} last ${front.last ?? '-'} settlement ${front.settlement ?? '-'}`;
  if (body.meta?.mock) return warn(`${what}; simulated (mock), not Eurex`);
  if (f.status === 'fresh') return ok(`${what}; fresh (${f.ageMinutes} min old, market open)`);
  if (f.status === 'closed') return ok(`${what}; market closed, last quote ${body.meta.asOf} (session end ${f.lastClose})`);
  if (f.status === 'missing') return warn(`${what}; no quote time`);
  return warn(`${what}; stale: ${f.ageMinutes} min old, market ${f.open ? 'open' : 'closed'}`);
}));

add('Market data: DAX snapshot', async () => {
  const { res, body } = await getJson(`${G}/api/market/index/DE0008469008`);
  if (res.status !== 200 || !Number.isFinite(body?.last)) return fail(`${res.status} ${body?.error || 'no last value'}`);
  return ok(`DAX ${body.last}${body.meta?.mock ? ' (simulated for the demo, labelled)' : ''}`);
});

add('News: items from every source', async () => {
  const { res, body } = await getJson(`${G}/api/news?source=all&limit=30`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  const items = body.items || [];
  if (!items.length) return fail('no items');
  const bySource = items.reduce((m, i) => ({ ...m, [i.source]: (m[i.source] || 0) + 1 }), {});
  const broken = items.filter((i) => !i.title || !i.url).length;
  const missing = ['eurex-circulars', 'dbg-press', 'feeds'].filter((s) => !bySource[s]);
  const detail = `${items.length} items (${Object.entries(bySource).map(([s, n]) => `${s} ${n}`).join(', ')})`;
  if (broken) return fail(`${detail}; ${broken} without title or link`);
  if (missing.length) return warn(`${detail}; none from ${missing.join(', ')} among the latest 30`);
  return ok(detail);
});
add('News: RSS is valid RSS 2.0 with items', async () => {
  const res = await get(`${G}/api/news.rss`);
  const xml = await res.text();
  if (res.status !== 200) return fail(`${res.status}`);
  if (!/xml/.test(res.headers.get('content-type') || '')) return fail(`content-type ${res.headers.get('content-type')}`);
  const r = rssCheck(xml);
  if (!r.ok) return fail(r.problems.slice(0, 3).join('; '));
  if (!r.items) return fail('valid, but no items');
  return ok(`${r.items} items, well-formed`);
});

add(`Archive: versions of ${ARCHIVED_PAGE}`, async () => {
  const { res, body } = await getJson(`${G}/api/archive?path=${encodeURIComponent(ARCHIVED_PAGE)}`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  const items = body.items || [];
  if (!items.length) return fail('no versions');
  const shown = await get(new URL(items[0].url, G).href);
  await shown.text();
  if (shown.status !== 200) return fail(`${items.length} versions, newest answers ${shown.status}`);
  return ok(`${items.length} versions, newest from ${items[0].validFrom} answers 200`);
});

add('Content as JSON: /api/content/dbg-de', async () => {
  const { res, body } = await getJson(`${G}/api/content/dbg-de`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  const sections = body.sections?.length || 0;
  if (!sections || !body.metadata?.title) return fail(`${sections} sections, title "${body.metadata?.title || ''}"`);
  return ok(`"${body.metadata.title}", ${sections} sections`);
});

[['group', G], ['eurex', E]].forEach(([brand, base]) => add(`Query index (${brand}): at least ${MIN_INDEX[brand]} pages`, async () => {
  const { res, body } = await getJson(`${base}/query-index.json?limit=2000`);
  if (res.status !== 200) return fail(`${res.status}`);
  const n = body.total ?? body.data?.length ?? 0;
  if (n < MIN_INDEX[brand]) return fail(`${n} pages`);
  return ok(`${n} pages`);
}));

/* A/B and audiences: the forced variants of the links on the demo pages */
const metasOf = (html) => Object.fromEntries([...html.matchAll(/<meta\s+name="([^"]+)"\s+content="([^"]*)"/gi)]
  .map(([, n, c]) => [n.toLowerCase(), c.replace(/&#x26;|&amp;/g, '&')]));
const mainText = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

DEMO_LINK_PAGES.forEach((path) => add(`A/B: forced variants linked from ${path}`, async () => {
  const served = await get(`${G}${path}`);
  const html = await served.text();
  if (served.status !== 200) return fail(`page answers ${served.status}`);
  const metas = metasOf(html);
  const control = await (await get(`${G}${path}.plain.html`)).text();
  const links = [...new Set([...control.matchAll(/href="([^"]+)"/g)].map(([, h]) => h.replace(/&amp;/g, '&'))
    .filter((h) => h.startsWith(path) && /[?&](experiment|audience)=/.test(h)))];
  if (!links.length) return fail('no ?experiment= or ?audience= links on the page');
  const results = [];
  // eslint-disable-next-line no-restricted-syntax
  for (const link of links) {
    const search = link.slice(link.indexOf('?'));
    const v = forcedVariant(metas, search);
    if (v.error) {
      results.push(`${search}: FAIL ${v.error}`);
    } else if (!v.path) {
      results.push(`${search}: the page itself`);
    } else {
      // eslint-disable-next-line no-await-in-loop
      await sleep(GAP);
      // eslint-disable-next-line no-await-in-loop
      const variant = await get(`${G}${v.path}.plain.html`);
      // eslint-disable-next-line no-await-in-loop
      const text = await variant.text();
      if (variant.status !== 200) results.push(`${search}: FAIL ${v.path} answers ${variant.status}`);
      else if (mainText(text) === mainText(control)) results.push(`${search}: FAIL ${v.path} is the same as the page`);
      else results.push(`${search}: ${v.path}`);
    }
  }
  const detail = `${results.join(' | ')} (from the metadata and the variant documents; the swap itself runs in the browser)`;
  return results.some((r) => r.includes('FAIL')) ? fail(detail) : ok(detail);
}));

/* the gate: /migration-status goes to the Adobe sign-in on both hosts */
async function signInChain(url) {
  const hops = [];
  let next = url;
  for (let i = 0; i < 4; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await get(next, { redirect: 'manual' });
    await res.arrayBuffer().catch(() => {});
    const location = res.headers.get('location');
    hops.push(`${res.status}`);
    if (!location || res.status < 300 || res.status >= 400) return { hops, final: next, status: res.status };
    next = new URL(location, next).href;
    if (/adobelogin\.com|\.adobe\.com/.test(new URL(next).host)) return { hops, final: next, signIn: true };
  }
  return { hops, final: next };
}
[[G, '/migration-status'], [G, '/migration-status/import-center'], [E, '/migration-status'], [E, '/migration-status/import-center']]
  .forEach(([base, path]) => add(`Gate: ${new URL(base).host}${path} asks for the Adobe sign-in`, async () => {
    const r = await signInChain(`${base}${path}`);
    if (!r.signIn) return fail(`ends at ${r.final} (${r.hops.join(' > ')}${r.status ? `, ${r.status}` : ''})`);
    return ok(`${r.hops.join(' > ')} > ${new URL(r.final).host}`);
  }));

add('Import monitor: import API up', async () => {
  const headers = IMPORT_TOKEN ? { authorization: `Bearer ${IMPORT_TOKEN}` } : {};
  const { res, body } = await getJson(`${G}/api/import/runs?limit=5`, { headers });
  if (!IMPORT_TOKEN) {
    if (res.status === 401) return ok('protected (401 without sign-in); set DEMO_CHECK_IMPORT_TOKEN to read the runs');
    return fail(`expected 401 without a token, got ${res.status}`);
  }
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  const [last] = body.items || [];
  if (!last) return warn('no runs yet');
  return last.ok ? ok(`last run ${last.feed} at ${last.at || last.time || '?'} ok`) : warn(`last run ${last.feed} failed`);
});

/* ---------- run ---------- */

console.log(`Demo readiness check, ${new Date().toISOString()}`);
console.log(`group ${G}, eurex ${E}; pages from the repo list and the live demo pages (the demo script is behind the sign-in)\n`);
const results = [];
// eslint-disable-next-line no-restricted-syntax
for (const { name, run } of checks) {
  const started = performance.now();
  let result;
  try {
    // eslint-disable-next-line no-await-in-loop
    result = await run();
  } catch (e) {
    result = fail(e.name === 'TimeoutError' ? `no answer within ${TIMEOUT} ms` : e.message);
  }
  const line = { name, ms: Math.round(performance.now() - started), ...result };
  results.push(line);
  console.log(formatLine(line));
  // eslint-disable-next-line no-await-in-loop
  await sleep(GAP);
}
const s = summarize(results);
console.log(`\n${s.total} checks: ${s.ok} OK, ${s.warn} WARN, ${s.fail} FAIL`);
process.exitCode = s.exitCode;
