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
 * line) lets the check read the import monitor's runs and the change log's origins; without it
 * the check only sees that the import API is up and protected.
 *
 * Since order 43 also: the security headers and the same-host HTTPS redirect of both hosts, the
 * RSS feeds in German and English and the news pages that link them, archive versions without
 * duplicates, the Eurex product search band and the DAX page's charts, the English glossary and
 * audio pages (WARN while they are not published) and the change log's schedule entries; since
 * order 49 the English demo pages, the English nav's product search, the language map pairs and
 * the UK date style of English source lines; since order 56 that the headers and footers link the
 * showcase, not www, for every page the showcase has (FAIL), counting the www pages it does not
 * have yet (WARN, unless it is on the list of pages kept on www on purpose, kept-on-www.mjs, since
 * order 76); since order 60 (with the token only)
 * that the instrument import refuses a faulty file whole, which writes nothing; since order 68
 * the live IR lists (/api/news for the three IR sources in German and English, and their six list
 * pages on the brand host); since order 83 the dark site: off for both brands, and a fresh copy of
 * each dark-site document (GET /api/darksite).
 */
import {
  quoteFreshness, rssCheck, forcedVariant, noindex, summarize, formatLine, securityProblems,
  httpsRedirectOk, rssChannel, germanTitle, duplicateValidFrom, productSearchBand, blockCount,
  newsFeedUrl, viaCount, unprovableRequests, graphqlProblems, oldPending, notLimited, openapiProblems, changesProblems, statusProblems, servedLang, navLinkFor, missingPairs, hasUkFormatter, wwwLinks,
  REFUSED_CSV, refusedWhole, IR_LISTS, newsEntries, keptOnWww, darksiteVerdicts,
  nextjsProblems, pageContentProblems, changesCacheVerdict, changesAge, pressListProblems, rateCost, copyProblems, sbomProblems, alternatesProblems, eurexPair, serviceStatusProblems, versionVerdict, eurexGermanProblems, eurexGermanIndexProblems,
  bodySearchVerdict, adHocDepthVerdict, searchPagingVerdict, importPlansVerdict, eurexProductsVerdict,
  announcementPlanVerdict, announcementNewestVerdict, changesLogVerdict, circularPlanVerdict,
  vendorListVerdict, suspensionsVerdict, faultyFileVerdict,
  eurexProductsProblems,
} from './checks.mjs';
import { keptPaths } from './kept-on-www.mjs';
// order 166b: plan 394's connector, mapping and row check, run here on the faulty showcase file
import '../workers/dbg-edge/src/import/formats.js';
import { CONNECTORS } from '../workers/dbg-edge/src/import/connectors.js';
import { TARGETS } from '../workers/dbg-edge/src/import/plan-targets.js';
import { applyMapping } from '../workers/dbg-edge/src/import/mapping.js';
import { planRows } from '../workers/dbg-edge/src/plans.js';
import { suspensionRows } from '../workers/dbg-edge/src/import/suspensions.js';
// www's own count of a list ("43 Ergebnisse"), as the Worker reads it
import { listTotal } from '../workers/dbg-edge/src/api/news.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const G = opt('group', 'https://deutsche-boerse.goeslive.today').replace(/\/$/, '');
const E = opt('eurex', 'https://eurex.goeslive.today').replace(/\/$/, '');
// the headless example (order 108), its own Worker
const N = opt('nextjs', 'https://dbg-nextjs.goeslive.today').replace(/\/$/, '');
// the size-S demo site (order 139): only read, never changed
const S = opt('s-demo', 'https://main--dbg-s-demo--moved-permanently.aem.live').replace(/\/$/, '');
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
/** the size-S demo site dbg-s-demo (order 139): its home and the two page types the demo shows */
const S_DEMO_PAGES = [
  ['size-S demo home', '/'],
  ['size-S demo landing', '/landing'],
  ['size-S demo article', '/article'],
];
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
S_DEMO_PAGES.forEach(([name, path]) => add(`Page: ${name} dbg-s-demo${path}`, () => page(S, path)));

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

// order 164: each product by its own trading hours (EUREX_SESSIONS); FBEU (08:00-19:00 CET) too
['FDAX', 'FESX', 'FGBL', 'FBEU'].forEach((product) => add(`Eurex futures ${product} quotes`, async () => {
  const { res, body } = await getJson(`${E}/api/market/eurex/futures/${product}`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''} ${body?.message || ''}`);
  const priced = (body.expiries || []).filter((x) => Number.isFinite(x.last) || Number.isFinite(x.settlement));
  if (!priced.length) return fail('no expiry with a price');
  const f = quoteFreshness(body.meta?.asOf, new Date(), { delayMinutes: body.meta?.delayMinutes ?? 15, product });
  const front = priced[0];
  const what = `${priced.length} expiries, ${front.expiry} last ${front.last ?? '-'} settlement ${front.settlement ?? '-'}`;
  if (body.meta?.mock) return warn(`${what}; simulated (mock), not Eurex`);
  if (f.status === 'fresh') return ok(`${what}; fresh (${f.ageMinutes} min old, market open; ${f.rule})`);
  if (f.status === 'closed') return ok(`${what}; market closed, last quote ${body.meta.asOf} (session end ${f.lastClose})`);
  // order 173: a thin market's book may not change for hours (www's own state, not our copy)
  if (f.status === 'unchanged') return ok(`${what}; www shows no ${product} order change since ${f.since} (${f.ageMinutes} min, market open; ${f.rule})`);
  if (f.status === 'missing') return warn(`${what}; no quote time`);
  return warn(`${what}; stale: ${f.ageMinutes} min old, market ${f.open ? 'open' : 'closed'} (${f.rule})`);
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

/* ---------- since order 43 ---------- */

[[G, '/dbg-de'], [E, '/ex-en']].forEach(([base, path]) => add(`Security headers: ${new URL(base).host}${path}`, async () => {
  const res = await get(`${base}${path}`);
  await res.arrayBuffer();
  if (res.status !== 200) return fail(`${res.status}`);
  const problems = securityProblems(res.headers);
  if (problems.length) return fail(problems.join('; '));
  return ok('nosniff, Referrer-Policy, X-Frame-Options, frame-ancestors, Permissions-Policy');
}));
[[G, '/dbg-de/produktsuche?q=dax'], [E, '/ex-en/markets?x=1']].forEach(([base, path]) => {
  const from = `${base.replace(/^https:/, 'http:')}${path}`;
  add(`HTTPS redirect: ${from}`, async () => {
    const res = await get(from, { redirect: 'manual' });
    await res.arrayBuffer().catch(() => {});
    const location = res.headers.get('location');
    if (!httpsRedirectOk(from, res.status, location)) return fail(`${res.status} to ${location || '-'}`);
    return ok(`${res.status} to ${location}`);
  });
});

[['de', 'de-DE'], ['en', 'en']].forEach(([lang, language]) => add(`RSS (${lang}): channel in ${lang === 'de' ? 'German' : 'English'}, well-formed, with items`, async () => {
  const res = await get(`${G}/api/news.rss?source=all&lang=${lang}`);
  const xml = await res.text();
  if (res.status !== 200) return fail(`${res.status}`);
  const r = rssCheck(xml);
  const ch = rssChannel(xml);
  if (!r.ok) return fail(r.problems.slice(0, 3).join('; '));
  if (!r.items) return fail('no items');
  if (ch.language !== language) return fail(`language ${ch.language || '-'}, expected ${language}`);
  if (germanTitle(ch.title) !== (lang === 'de')) return fail(`title "${ch.title}"`);
  return ok(`"${ch.title}", ${ch.language}, ${r.items} items`);
}));
let feedCode = null;
[['/dbg-de/media', 'de-DE'], ['/dbg-en/media', 'en']].forEach(([path, language]) => add(`RSS link: ${path} links the feed of its language`, async () => {
  const res = await get(`${G}${path}`);
  const html = await res.text();
  if (res.status !== 200) return fail(`${res.status}`);
  const feed = newsFeedUrl(html, path);
  if (!feed) return fail('no news-feed block on the page');
  feedCode ??= await (await get(`${G}/blocks/news-feed/feed.js`)).text();
  if (!feedCode.includes('news.rss')) return fail('the news-feed block code has no feed link');
  await sleep(GAP);
  const xml = await (await get(`${G}${feed}`)).text();
  const ch = rssChannel(xml);
  if (!rssCheck(xml).ok || ch.language !== language) return fail(`${feed}: language ${ch.language || '-'}`);
  return ok(`${feed} (${ch.language}; the link is added by the news-feed block in the browser)`);
}));

add(`Archive: one version per publish of ${ARCHIVED_PAGE}, archive page with ?path=`, async () => {
  const { res, body } = await getJson(`${G}/api/archive?path=${encodeURIComponent(ARCHIVED_PAGE)}`);
  if (res.status !== 200) return fail(`${res.status}`);
  const dup = duplicateValidFrom(body.items);
  if (dup.length) return fail(`${dup.length} validFrom shared: ${dup.join(', ')}`);
  await sleep(GAP);
  const pageRes = await get(`${G}/dbg-de/demo/seitenarchiv?path=${encodeURIComponent(ARCHIVED_PAGE)}`);
  await pageRes.arrayBuffer();
  if (pageRes.status !== 200) return fail(`archive page answers ${pageRes.status}`);
  return ok(`${body.items.length} versions, all different validFrom; archive page 200`);
});

add('Eurex home: product search band under the stage (section aside-first)', async () => {
  const res = await get(`${E}/ex-en`);
  const band = productSearchBand(await res.text());
  if (res.status !== 200) return fail(`${res.status}`);
  if (!band) return fail('no aside-first section with the product search');
  return ok(`"${band.label}" -> ${band.href}`);
});
add('Eurex DAX page: column-line charts', async () => {
  const res = await get(`${E}/ex-en/markets/idx/dax`);
  const n = blockCount(await res.text(), 'chart', 'column-line');
  if (res.status !== 200) return fail(`${res.status}`);
  if (!n) return fail('no chart column-line block');
  return ok(`${n} column-line charts`);
});

[['English glossary', '/dbg-en/about-us/contact/glossary'], ['English audio page', '/dbg-en/media/media-library/audio']]
  .forEach(([name, path]) => add(`Page: ${name} ${path}`, async () => {
    const r = await page(G, path);
    return r.status === 'FAIL' ? warn(`${r.detail} (not published yet?)`) : r;
  }));

add(`Change log: schedule entries of ${ARCHIVED_PAGE} (7 days)`, async () => {
  if (!IMPORT_TOKEN) return ok('skipped: needs the sign-in or DEMO_CHECK_IMPORT_TOKEN');
  const { res, body } = await getJson(`${G}/api/import/audit?since=7d&path=${encodeURIComponent(ARCHIVED_PAGE)}`, {
    headers: { authorization: `Bearer ${IMPORT_TOKEN}` },
  });
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  // since order 83 a scheduled publish is approved first (via scheduled-four-eyes)
  const n = viaCount(body.items, 'schedule') + viaCount(body.items, 'scheduled-four-eyes');
  if (!n) return fail(`${body.items?.length || 0} entries, none with via schedule`);
  return ok(`${n} entries via schedule of ${body.items.length}`);
});

// since order 92 a schedule request names its requester from the admin log; without one it
// cannot be approved
add('Approvals: pending schedule requests have a requester from the admin log', async () => {
  if (!IMPORT_TOKEN) return ok('skipped: needs the sign-in or DEMO_CHECK_IMPORT_TOKEN');
  const { res, body } = await getJson(`${G}/api/import/approvals?status=pending`, {
    headers: { authorization: `Bearer ${IMPORT_TOKEN}` },
  });
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  const missing = unprovableRequests(body.items);
  if (missing.length) return warn(`Anfrage ohne nachweisbaren Antragsteller: ${missing.join(', ')}`);
  return ok(`${body.items?.length || 0} pending, each with a requester`);
});

// since order 95: rehearsal leftovers; a person rejects them on /migration-status/freigaben
add('Approvals: no pending request older than 24 hours', async () => {
  if (!IMPORT_TOKEN) return ok('skipped: needs the sign-in or DEMO_CHECK_IMPORT_TOKEN');
  const { res, body } = await getJson(`${G}/api/import/approvals?status=pending`, {
    headers: { authorization: `Bearer ${IMPORT_TOKEN}` },
  });
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`);
  const old = oldPending(body.items);
  if (old.length) return warn(`reject before the demo: ${old.join(', ')}`);
  return ok(`${body.items?.length || 0} pending, none older than 24 h`);
});

/* ---------- since order 95: the GraphQL endpoint (read-only, no writes) ---------- */

add('GraphQL: a small query answers with data, a mutation is refused', async () => {
  const post = async (query) => {
    const { res, body } = await getJson(`${G}/api/graphql`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }),
    });
    return { status: res.status, body };
  };
  const answer = await post('{ pages(brand: DBG, limit: 1) { total items { path } } }');
  await sleep(GAP);
  const refusal = await post('mutation { pages { total } }');
  const problems = graphqlProblems(answer, refusal);
  if (problems.length) return fail(problems.join('; '));
  return ok(`${fmtNum(answer.body.data.pages.total)} pages; the mutation refused (400, read-only)`);
});

/* ---------- since order 104: the Worker's own probes ---------- */

add('Status: /api/status has fresh probe runs, every check up', async () => {
  const { res, body } = await getJson(`${G}/api/status`);
  const { fail: failing, warn: warning } = statusProblems(res.status, body);
  if (failing.length) return fail(failing.join('; '));
  if (warning.length) return warn(warning.join('; '));
  return ok(`${body.checks.length} checks up, newest run ${body.checkedAt}`);
});

/* ---------- since order 100: the publish event feed ---------- */

add('Changes: /api/changes answers (7 days), own fields only, nothing personal', async () => {
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const { res, body } = await getJson(`${G}/api/changes?since=${encodeURIComponent(since)}`);
  const problems = changesProblems(res.status, body);
  if (problems.length) return fail(problems.join('; '));
  const newest = body.items[0];
  return ok(`${body.items.length} changes in 7 days${newest ? `, newest ${newest.action} ${newest.path} ${newest.at}` : ''}`);
});

/* ---------- since order 116: tonight's additions (orders 108-114) ---------- */

add('Headless example: dbg-nextjs answers 200, noindex, with the security headers', async () => {
  const res = await get(`${N}/`);
  const html = await res.text();
  const problems = nextjsProblems(res.status, res.headers, html);
  if (problems.length) return fail(problems.join('; '));
  const hashes = (res.headers.get('content-security-policy').match(/'sha256-/g) || []).length;
  return ok(`200, noindex, CSP with ${hashes} script hashes, HSTS, frame-ancestors 'none'`);
});

add('GraphQL: page(path:) content with structured blocks, cost 11', async () => {
  const query = '{ page(path: "/dbg-en/about-us/deutsche-boerse-group") { title content { items { name form entries { title } table { header } feed { source } video { src } } } } }';
  const res = await get(`${G}/api/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) });
  const body = await res.json().catch(() => null);
  const rate = res.headers.get('x-rate-limit');
  const problems = pageContentProblems({ status: res.status, body, rate });
  if (problems.length) return fail(problems.join('; '));
  const items = body.data.page.content.items;
  return ok(`${items.length} items, ${items.filter((i) => i.form).length} with a structured form, cost ${rateCost(rate)}`);
});

// order 175: how deep the cron's admin log read reaches (a cut read would leave entries out)
add('Changes: the admin log read reaches the whole 24-hour window (pages of 10)', async () => {
  const { res, body } = await getJson(`${G}/api/status`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = changesLogVerdict(body.changesLog);
  if (v.status === 'FAIL') return fail(v.detail);
  return v.status === 'WARN' ? warn(v.detail) : ok(v.detail);
});

add('Changes: a second request a few seconds later answers fast (the cron\'s copy or the cache)', async () => {
  const one = async () => {
    const res = await get(`${G}/api/changes`);
    const body = await res.json().catch(() => null);
    return {
      tookMs: body?.meta?.tookMs ?? Infinity, colo: (res.headers.get('cf-ray') || '').split('-').pop() || '?', age: changesAge(res.headers),
    };
  };
  const first = await one();
  await sleep(Math.max(GAP, 3000));
  const verdict = changesCacheVerdict(first, await one());
  return { status: verdict.status, detail: verdict.detail };
});

add('News: a press list beyond its first page (50 items), total, more, showcaseUrl', async () => {
  const { res, body } = await getJson(`${G}/api/news?source=dbg-press&lang=en&limit=50`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const problems = pressListProblems(body);
  if (problems.length) return fail(problems.join('; '));
  return ok(`${body.items.length} of ${fmtNum(body.total)}, more: true, ${body.items.filter((i) => i.showcaseUrl).length} with a showcase copy`);
});

/* ---------- since order 129: the Eurex product sheet (ema-adobe's order 126) ---------- */

add('Eurex products: the sheet /data/eurex-products gives at least 4 valid products, FBEU answers with rows', async () => {
  const sheet = await getJson('https://main--dbg-eurex--moved-permanently.aem.live/data/eurex-products.json');
  await sleep(GAP);
  const fbeu = await getJson(`${E}/api/market/eurex/futures/FBEU`);
  const { problems, products } = eurexProductsProblems(sheet.res.ok ? sheet.body : null, fbeu.res.ok ? fbeu.body : null);
  if (!sheet.res.ok) problems.unshift(`the sheet answered ${sheet.res.status}`);
  if (!fbeu.res.ok) problems.unshift(`FBEU answered ${fbeu.res.status}`);
  if (problems.length) return fail(problems.join('; '));
  return ok(`${products.length} products (${products.join(', ')}); FBEU ${fbeu.body.expiries.length} expiries`);
});

/* ---------- since order 128: the search API ---------- */

add('Search: /api/search answers the site search\'s ranking (dax, German), 400 for one letter', async () => {
  const { res, body } = await getJson(`${G}/api/search?q=dax&lang=de&limit=5`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  if (!(body.total > 0) || !body.items?.length || !body.index?.pages) return fail(`total ${body.total}, ${body.items?.length} items, index ${JSON.stringify(body.index)}`);
  if (!res.headers.get('etag')) return fail('no ETag');
  await sleep(GAP);
  const short = await getJson(`${G}/api/search?q=a`);
  if (short.res.status !== 400 || short.body?.error !== 'bad-request') return fail(`q=a answered ${short.res.status}`);
  return ok(`${body.total} results, first ${body.items[0].path}, index of ${body.index.pages} pages; q=a 400`);
});

// order 154: the site search over the page text (a word only in the Auditor page's text)
add('Search: a word only in a page\'s text finds that page, with a snippet (PricewaterhouseCoopers)', async () => {
  const { res, body } = await getJson(`${G}/api/search?q=PricewaterhouseCoopers&lang=en&limit=10`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = bodySearchVerdict(body, { path: '/dbg-en/investor-relations/corporate-governance/auditor', word: 'PricewaterhouseCoopers' });
  if (v.status === 'FAIL') return fail(v.detail);
  if (v.status === 'WARN') return warn(v.detail);
  return ok(v.detail);
});

// order 158: the IR ad-hoc list whole, as www shows it (one request to www, a browser's agent;
// a 403, 429 or no answer: the floor)
add('IR depth: /api/news holds the whole German ad-hoc list (at least www\'s count)', async () => {
  const { res, body } = await getJson(`${G}/api/news?source=dbg-ad-hoc&lang=de&limit=300`);
  if (res.status !== 200 || !Array.isArray(body?.items)) return fail(`HTTP ${res.status}`);
  await sleep(GAP);
  let wwwTotal = null;
  let wwwStatus = null;
  try {
    const www = await get('https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen', {
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', accept: 'text/html' },
    });
    wwwStatus = www.status;
    if (www.ok) wwwTotal = listTotal(await www.text());
  } catch { /* the floor */ }
  const v = adHocDepthVerdict({ items: body.items.length, wwwTotal, wwwStatus });
  if (v.status === 'FAIL') return fail(v.detail);
  return v.status === 'WARN' ? warn(v.detail) : ok(v.detail);
});

// order 158: the site search block asks for 20 a page; the pages continue each other
add('Search: pages of 20 equal one page of 50 (clearing, German), the same total', async () => {
  const q = `${G}/api/search?q=clearing&lang=de`;
  const fifty = await getJson(`${q}&limit=50`);
  await sleep(GAP);
  const first = await getJson(`${q}&limit=20`);
  await sleep(GAP);
  const second = await getJson(`${q}&limit=20&offset=20`);
  const v = searchPagingVerdict(fifty.body, first.body, second.body);
  return v.status === 'OK' ? ok(v.detail) : fail(v.detail);
});

// order 161: the Import Center's plans (public counts in /api/status) and the Eurex product list
add('Import plans: the runner read /import-plans in the last minutes, the four connectors are registered', async () => {
  const { res, body } = await getJson(`${G}/api/status`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = importPlansVerdict(body.importPlans);
  if (v.status === 'FAIL') return fail(v.detail);
  return v.status === 'WARN' ? warn(v.detail) : ok(v.detail);
});

add('Eurex products: the product search holds the Eurex product list (at least 3,000)', async () => {
  const { res, body } = await getJson(`${G}/api/instruments/search?venue=Eurex&limit=1`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = eurexProductsVerdict(body.total);
  return v.status === 'OK' ? ok(v.detail) : fail(v.detail);
});

// order 162: the Import Center's vendor list (plans 367, 250), suspensions (394) and the daily PDF
add('Vendor list: the vendor count from the dropped files, names matched from the public vendor list', async () => {
  const { res, body } = await getJson(`${G}/api/vendors`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = vendorListVerdict(body);
  if (v.status === 'FAIL') return fail(v.detail);
  return v.status === 'WARN' ? warn(v.detail) : ok(v.detail);
});

add('Suspensions: the current list read, the daily notice PDF with its date', async () => {
  const { res, body } = await getJson(`${G}/api/suspensions`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = suspensionsVerdict(body);
  if (v.status === 'FAIL') return fail(v.detail);
  return v.status === 'WARN' ? warn(v.detail) : ok(v.detail);
});

// order 166b: the faulty example file beside the drop field: offered, and refused by plan 394's
// connector (run here on the downloaded file with the live plan row; nothing is dropped live)
add('Import Center: the faulty example file (plan 394) is offered and refused by the connector for its bad row', async () => {
  const res = await fetch(`${G}/api/import/sample/suspensions-faulty`, { signal: AbortSignal.timeout(TIMEOUT) });
  const name = res.headers.get('x-file-name');
  const bytes = new Uint8Array(await res.arrayBuffer());
  let error = null;
  if (res.status === 200) {
    const sheet = await (await fetch('https://main--dbg-com--moved-permanently.aem.page/import-plans.json', { signal: AbortSignal.timeout(TIMEOUT) })).json();
    const plan = planRows(sheet).find((p) => p.number === 394);
    if (!plan || plan.error) return fail(`plan 394 is not in the plans sheet${plan?.error ? `: ${plan.error}` : ''}`);
    try {
      const { files } = await CONNECTORS[plan.connector].read({ name, bytes }, plan);
      suspensionRows(files.flatMap((f) => applyMapping(f, plan.mapping, { required: TARGETS[plan.target].required })));
    } catch (e) { error = e.message; }
  }
  const v = faultyFileVerdict({ status: res.status, name, error });
  return v.status === 'OK' ? ok(v.detail) : fail(v.detail);
});

// order 167: the IR announcement details copied from www by plan 9600
add('Announcements: plan 9600 read and run in the last hour, details copied N of M (pilot and backfill WARN)', async () => {
  const { res, body } = await getJson(`${G}/api/status`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = announcementPlanVerdict(body.importPlans?.announcements);
  if (v.status === 'FAIL') return fail(v.detail);
  return v.status === 'WARN' ? warn(v.detail) : ok(v.detail);
});

// order 203: the Eurex circulars plan (copied / left / failed; WARN before its first run and
// while circulars are left)
add('Circulars: the Eurex circulars plan, circulars copied N of M (pilot, backfill and not run yet WARN)', async () => {
  const { res, body } = await getJson(`${G}/api/status`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const v = circularPlanVerdict(body.importPlans?.circulars);
  if (v.status === 'FAIL') return fail(v.detail);
  return v.status === 'WARN' ? warn(v.detail) : ok(v.detail);
});

add('Announcements: the newest item of each IR list (DE and EN) has its page on the showcase', async () => {
  const lists = [];
  for (const source of ['dbg-ad-hoc', 'dbg-voting-rights', 'dbg-regulatory']) {
    for (const lang of ['de', 'en']) {
      // eslint-disable-next-line no-await-in-loop
      const { res, body } = await getJson(`${G}/api/news?source=${source}&lang=${lang}&limit=1`);
      if (res.status !== 200) return fail(`${source} ${lang}: HTTP ${res.status}`);
      lists.push({ source, lang, item: body.items?.[0] || null });
    }
  }
  const v = announcementNewestVerdict(lists);
  return v.status === 'OK' ? ok(v.detail) : fail(v.detail);
});

/* ---------- since order 125: the public copies of the documentation, the types and the example ---------- */

const copy = async (path, want) => {
  const res = await get(`${G}${path}`);
  const text = await res.text();
  return { res, text, problems: copyProblems(res.status, res.headers, text, want) };
};

add('Docs: /api/docs is the README as HTML, with an ETag that answers 304', async () => {
  const { res, text, problems } = await copy('/api/docs', { type: 'text/html', etag: true, contains: 'Data APIs of the showcase' });
  if (problems.length) return fail(problems.join('; '));
  await sleep(GAP);
  const again = await get(`${G}/api/docs`, { headers: { 'if-none-match': res.headers.get('etag') } });
  if (again.status !== 304) return fail(`If-None-Match answered ${again.status}, want 304`);
  return ok(`${fmtNum(text.length)} characters, ${res.headers.get('etag')}, 304 on If-None-Match`);
});

add('Docs: /api/docs.md is the README as Markdown', async () => {
  const { text, problems } = await copy('/api/docs.md', { type: 'text/markdown', contains: '# Data APIs of the showcase' });
  return problems.length ? fail(problems.join('; ')) : ok(`${fmtNum(text.length)} characters`);
});

add('Types: /api/types/api.d.ts and graphql.d.ts', async () => {
  const api = await copy('/api/types/api.d.ts', { type: 'text/plain', etag: true, contains: 'export interface paths' });
  await sleep(GAP);
  const gql = await copy('/api/types/graphql.d.ts', { type: 'text/plain', etag: true, contains: 'export type Query = {' });
  const problems = [...api.problems.map((p) => `api.d.ts: ${p}`), ...gql.problems.map((p) => `graphql.d.ts: ${p}`)];
  return problems.length ? fail(problems.join('; ')) : ok(`api.d.ts ${fmtNum(api.text.length)}, graphql.d.ts ${fmtNum(gql.text.length)} characters`);
});

add('Example source: /api/examples/nextjs lists the files, lib/map.mjs answers as text', async () => {
  const index = await copy('/api/examples/nextjs', { type: 'text/html', etag: true, contains: 'href="/api/examples/nextjs/lib/map.mjs"' });
  await sleep(GAP);
  const file = await copy('/api/examples/nextjs/lib/map.mjs', { type: 'text/plain', etag: true, contains: 'export function pageView' });
  const problems = [...index.problems.map((p) => `index: ${p}`), ...file.problems.map((p) => `lib/map.mjs: ${p}`)];
  const files = (index.text.match(/<li><a href="\/api\/examples\/nextjs\//g) || []).length;
  return problems.length ? fail(problems.join('; ')) : ok(`${files} files listed, lib/map.mjs ${fmtNum(file.text.length)} characters`);
});

/* ---------- since order 134: the hreflang alternates the Worker writes into the head ---------- */

add('Alternates: /dbg-de/ueber-uns and /dbg-en/about-us carry hreflang de, en and x-default in the served head, each to the pair', async () => {
  const pair = { de: '/dbg-de/ueber-uns', en: '/dbg-en/about-us' };
  const host = new URL(G).host;
  const problems = [];
  for (const path of [pair.de, pair.en]) {
    // eslint-disable-next-line no-await-in-loop
    const res = await get(`${G}${path}`);
    // eslint-disable-next-line no-await-in-loop
    const html = await res.text();
    if (res.status !== 200) problems.push(`${path}: HTTP ${res.status}`);
    else problems.push(...alternatesProblems(html, pair, host).map((p) => `${path}: ${p}`));
    // eslint-disable-next-line no-await-in-loop
    await sleep(GAP);
  }
  return problems.length ? fail(problems.join('; ')) : ok('both pages: de, en and x-default to the pair');
});

// order 138: German Eurex pages (/ex-de) pair with /ex-en through the Eurex language map; until
// the first pair is in the map (ema-adobe's import), the line skips
add('Alternates (Eurex): the first /ex-de pair of the Eurex language map carries hreflang de, en and x-default (English) on both pages', async () => {
  const mapRes = await get(`${E}/language-map.json`);
  if (mapRes.status !== 200) return fail(`/language-map.json answered ${mapRes.status}`);
  const pair = eurexPair(await mapRes.json().catch(() => null));
  if (!pair) return ok('skipped: no /ex-de pair in the Eurex language map yet');
  const host = new URL(E).host;
  const problems = [];
  for (const path of [pair.de, pair.en]) {
    // eslint-disable-next-line no-await-in-loop
    await sleep(GAP);
    // eslint-disable-next-line no-await-in-loop
    const res = await get(`${E}${path}`);
    // eslint-disable-next-line no-await-in-loop
    const html = await res.text();
    if (res.status !== 200) problems.push(`${path}: HTTP ${res.status}`);
    else problems.push(...alternatesProblems(html, pair, host, { xDefault: 'en' }).map((p) => `${path}: ${p}`));
  }
  return problems.length ? fail(problems.join('; ')) : ok(`${pair.de} and ${pair.en}: de, en and x-default (English) to the pair`);
});

// order 145: which commit is serving; after a deploy (the workflow passes its commit and when it
// finished) it must be that commit, so a deploy that did not go out fails here
add('Version: /api/version names the commit that is serving (after a deploy: that deploy\'s)', async () => {
  const { res, body } = await getJson(`${G}/api/version`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const verdict = versionVerdict(body, {
    expected: process.env.DEMO_CHECK_EXPECT_COMMIT || null, finishedAt: process.env.DEMO_CHECK_DEPLOY_FINISHED || null,
  });
  return { status: verdict.status, detail: verdict.detail };
});

// order 144: www's Service Status (the IT pages' widget) through the Worker
add('Service Status: /api/service-status answers Reports, Systems and Interfaces with tables', async () => {
  const { res, body } = await getJson(`${G}/api/service-status?lang=en`);
  if (res.status !== 200) return fail(`HTTP ${res.status}`);
  const problems = serviceStatusProblems(body);
  if (problems.length) return fail(problems.join('; '));
  const tables = body.tabs.flatMap((t) => t.sections.flatMap((s) => s.groups)).filter((g) => g.rows.length).length;
  const note = body.meta.partial ? ' (one tab did not answer)' : '';
  return (body.meta.partial ? warn : ok)(`${tables} tables, ${body.tabs.map((t) => t.name).join(', ')}${note}`);
});

// order 149: German Eurex is live (ema-adobe's batches): the map, the German pages' lang and
// alternates, the query index and the sitemap
add('Eurex German: the language map has rows, its first /ex-de page answers lang de with its English alternate', async () => {
  const mapRes = await getJson(`${E}/language-map.json`);
  const rows = mapRes.body?.data || [];
  const pair = eurexPair({ data: rows });
  await sleep(GAP);
  const content = pair ? (await getJson(`${E}/api/content${pair.de}`)).body : null;
  const problems = eurexGermanProblems({ rows, content });
  return problems.length ? fail(problems.join('; ')) : ok(`${rows.length} pairs; ${pair.de} lang de, English alternate ${pair.en}`);
});

add('Eurex German: the /ex-de pages in the query index with lang de, every pair in the sitemap with its alternates, no fragments', async () => {
  const { body: index } = await getJson(`${E}/api/search-index.json?brand=eurex`);
  await sleep(GAP);
  const { body: map } = await getJson(`${E}/language-map.json`);
  await sleep(GAP);
  const sitemap = await (await get(`${E}/sitemap.xml`)).text();
  const { problems, pages } = eurexGermanIndexProblems({ index: index?.items || [], sitemap, rows: map?.data || [] });
  return problems.length ? fail(problems.join('; ')) : ok(`${pages} /ex-de pages in the index, ${(map?.data || []).length} pairs with alternates in the sitemap`);
});

add('SBOM: /api/sbom lists the three files, nextjs-headless.json is CycloneDX with components, both with an ETag', async () => {
  const index = await copy('/api/sbom', { type: 'text/html', etag: true, contains: 'href="/api/sbom/dbg-edge.json"' });
  await sleep(GAP);
  const file = await copy('/api/sbom/nextjs-headless.json', { type: 'application/vnd.cyclonedx+json', etag: true, contains: '"bomFormat": "CycloneDX"' });
  const bom = sbomProblems(file.text);
  const problems = [...index.problems.map((p) => `index: ${p}`), ...file.problems.map((p) => `nextjs-headless.json: ${p}`), ...bom.problems.map((p) => `nextjs-headless.json: ${p}`)];
  const files = (index.text.match(/<a href="\/api\/sbom\/[a-z0-9-]+\.json">/g) || []).length;
  return problems.length ? fail(problems.join('; ')) : ok(`${files} files listed, nextjs-headless.json ${bom.components} components`);
});

/* ---------- since order 99: the OpenAPI description ---------- */

add('OpenAPI: /api/openapi.json answers and parses (3.1)', async () => {
  const res = await get(`${G}/api/openapi.json`);
  const text = await res.text();
  const problems = openapiProblems(res.status, text);
  if (problems.length) return fail(problems.join('; '));
  const spec = JSON.parse(text);
  return ok(`OpenAPI ${spec.openapi}, ${Object.keys(spec.paths).length} paths`);
});

/* ---------- since order 96: the rate limits leave normal use alone ---------- */

const RATE_GROUPS = [
  ['graphql', '/api/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: '{ pages(limit: 1) { total } }' }) }],
  ['search', '/api/instruments/search?q=siemens&limit=1'],
  ['news', '/api/news?source=dbg-press&lang=en&limit=1'],
  ['content', '/api/search-index.json?brand=dbg'],
  ['other', '/api/market/index/DE0008469008'],
];
add('Rate limits: one request per API group answers 200, not 429', async () => {
  const results = [];
  await RATE_GROUPS.reduce((prev, [group, path, init]) => prev.then(async () => {
    if (results.length) await sleep(GAP);
    const res = await get(`${G}${path}`, init);
    results.push({ group, status: res.status });
  }), Promise.resolve());
  const problems = notLimited(results);
  if (problems.length) return fail(problems.join('; '));
  return ok(`${results.map((r) => r.group).join(', ')}: 200`);
});

/* ---------- since order 49: the English demo pages ---------- */

const EN_PAIRS = [
  ['/dbg-de/produktsuche', '/dbg-en/product-search'],
  ['/dbg-de/marktdaten', '/dbg-en/market-data'],
  ['/dbg-de/inhalte-als-api', '/dbg-en/content-as-api'],
];
EN_PAIRS.forEach(([, path]) => add(`English demo page: ${path} (200, noindex, lang en)`, async () => {
  const res = await get(`${G}${path}`);
  const html = await res.text();
  if (res.status !== 200) return fail(`${res.status}`);
  if (!noindex(res.headers, html)) return fail('200 but no noindex');
  const lang = servedLang(html, path, new URL(G).hostname);
  if (!lang.startsWith('en')) return fail(`the page would be in "${lang}"`);
  return ok(`200, noindex, lang ${lang}`);
}));
add('English nav: Name/ISIN/WKN opens /dbg-en/product-search', async () => {
  const res = await get(`${G}/dbg-en/nav.plain.html`);
  const target = navLinkFor(await res.text(), 'Name/ISIN/WKN');
  if (res.status !== 200) return fail(`${res.status}`);
  if (target !== '/dbg-en/product-search') return fail(`points to ${target || 'nothing'}`);
  return ok(target);
});
add('Language map pairs the three demo pages', async () => {
  const { res, body } = await getJson(`${G}/language-map.json`);
  if (res.status !== 200) return fail(`${res.status}`);
  const missing = missingPairs(body, EN_PAIRS);
  if (missing.length) return fail(`missing: ${missing.join('; ')}`);
  return ok(`${EN_PAIRS.length} pairs of ${body.data.length}`);
});
add('English source lines: UK date style', async () => {
  const res = await get(`${G}/scripts/api.js`);
  const js = await res.text();
  if (res.status !== 200) return fail(`scripts/api.js answers ${res.status}`);
  if (!hasUkFormatter(js)) return fail('the served scripts/api.js has no UK formatter (formatAsOf, en-GB, 24-hour)');
  return ok('the date shows in the browser only; the served scripts/api.js writes it in UK style (30 Nov 2026, 16:30)');
});

/* ---------- since order 56: nav and footer keep visitors on the showcase ---------- */

const indexPaths = {};
const pathsOf = (base) => {
  indexPaths[base] ||= getJson(`${base}/query-index.json?limit=2000`).then(({ res, body }) => {
    if (res.status !== 200 || !Array.isArray(body?.data)) throw new Error(`query index of ${base} answers ${res.status}`);
    return body.data.map((r) => r.path);
  });
  return indexPaths[base];
};
const list = (paths, n = 5) => `${paths.slice(0, n).join(', ')}${paths.length > n ? ` (+${paths.length - n} more)` : ''}`;
[[G, '/nav'], [G, '/dbg-en/nav'], [G, '/footer'], [G, '/dbg-en/footer'], [E, '/nav'], [E, '/footer']]
  .forEach(([base, doc]) => add(`Nav/footer stays on the showcase: ${new URL(base).host}${doc}`, async () => {
    const res = await get(`${base}${doc}.plain.html`);
    if (res.status !== 200) return fail(`${doc}.plain.html answers ${res.status}`);
    const html = await res.text();
    const { onShowcase, missing } = wwwLinks(html, await pathsOf(G), await pathsOf(E));
    // pages kept on www on purpose (kept-on-www.mjs) are fine; any other www page is a WARN
    const { kept, unknown } = keptOnWww(missing, keptPaths());
    const keptLine = `${kept.length} links to pages kept on www on purpose`;
    const unknownLine = `${unknown.length} links to www pages not on the showcase and not on the kept-on-www list`;
    if (onShowcase.length) {
      return fail(`${onShowcase.length} nav links www although the showcase has the page: ${list(onShowcase)}; ${keptLine}; ${unknownLine}`);
    }
    if (unknown.length) return warn(`${unknownLine}: ${list(unknown, 3)}; ${keptLine}`);
    return ok(kept.length ? keptLine : 'no links to www pages');
  }));

/* ---------- since order 60: the instrument import refuses a faulty file (no writes) ---------- */

add('Instrument import: a faulty file is refused whole (nothing written)', async () => {
  if (!IMPORT_TOKEN) return ok('skipped: needs DEMO_CHECK_IMPORT_TOKEN');
  const res = await get(`${G}/api/import/instruments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${IMPORT_TOKEN}`, 'content-type': 'text/csv' },
    body: REFUSED_CSV,
  });
  const body = await res.json().catch(() => null);
  if (!refusedWhole(res.status, body)) return fail(`${res.status} ${body?.error || ''} ${body?.message || ''}`.trim());
  return ok(`400 ${body.message}`);
});

/* ---------- since order 68: the live IR announcement lists (no writes) ---------- */

IR_LISTS.forEach(([source]) => ['de', 'en'].forEach((lang) => add(`IR list: /api/news ${source} (${lang}) has entries`, async () => {
  const { res, body } = await getJson(`${G}/api/news?source=${source}&limit=10&lang=${lang}`);
  if (res.status !== 200) return fail(`${res.status} ${body?.error || ''}`.trim());
  const n = newsEntries(body, source);
  if (!n) return fail(`${body?.items?.length || 0} items, none with title, link and date`);
  const stale = body.meta?.stale ? ', the last good answer (upstream down)' : '';
  return ok(`${n} entries, newest ${body.items[0].date}${stale}`);
})));
IR_LISTS.forEach(([, de, en]) => [de, en].forEach((path) => add(`IR list page: ${path}`, () => page(G, path))));

/* ---------- since order 83: the dark site (one request for the four lines) ---------- */

let darkStatus;
const darkLine = (name) => async () => {
  darkStatus ||= getJson(`${G}/api/darksite`).then(({ res, body }) => (res.status === 200 ? body : null)).catch(() => null);
  const line = darksiteVerdicts(await darkStatus).find((v) => v.name === name);
  return { status: line.status, detail: line.detail };
};
['Dark site off: dbg', 'Dark site off: eurex', 'Dark-site copy: dbg (de, en)', 'Dark-site copy: eurex (en)']
  .forEach((name) => add(name, darkLine(name)));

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
