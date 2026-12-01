#!/usr/bin/env node
/**
 * New website, size S (order 89), DRY RUN: plans a new brand site on the dbg-com code from the DA
 * site template (/library/site-template in dbg-com). It only reads (DA org list, the template's
 * documents) and writes the plan into tools/new-site/out/<site>/:
 *   content/*.html, content/metadata.json  the new site's documents, ready for DA
 *   site-config.json                       the repoless site config (no secrets)
 *   origins.diff                           the Worker's ORIGINS change (with --host), not applied
 *   calls.md, calls.json                   the numbered calls that would create the site
 * Creating the site is a separate, approved step (the calls in calls.md); this tool never writes.
 *
 * usage: node tools/new-site/new-site.mjs <site> --title "<title>" --lang de|en
 *          [--brand-theme <theme>] [--host <host>]
 * Reading DA needs a DA token in DA_TOKEN (or a proxy that adds it); the tool never prints it.
 * Docs: docs/neue-website-groesse-s.md. Pure part and tests: ./lib.mjs, test/new-site.test.mjs.
 */
import {
  mkdirSync, writeFileSync, readFileSync, readdirSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ORG, TEMPLATE_SITE, TEMPLATE_FOLDER, DOCUMENTS, parseArgs, checkSite, checkHost, checkTheme,
  fillDocument, mediaPaths, fillMetadata, siteConfig, originsDiff, callList,
} from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DA = 'https://admin.da.live';
// styles that every page loads, not themes
const BASE_STYLES = ['styles', 'fonts', 'lazy-styles', 'data-blocks', 'demo-badge', 'showcase-notice'];

const started = performance.now();
const timings = [];
let mark = started;
const step = (name) => {
  const now = performance.now();
  timings.push([name, Math.round(now - mark)]);
  mark = now;
};

const headers = process.env.DA_TOKEN ? { authorization: `Bearer ${process.env.DA_TOKEN}` } : {};
async function get(url) {
  const resp = await fetch(url, { headers });
  if (!resp.ok) throw new Error(`GET ${url}: ${resp.status}`);
  return resp;
}

/** every site name in the DA org (follows DA's continuation token) */
async function orgSites() {
  const names = [];
  let token = '';
  do {
    // eslint-disable-next-line no-await-in-loop
    const resp = await fetch(`${DA}/list/${ORG}`, {
      headers: { ...headers, ...(token ? { 'da-continuation-token': token } : {}) },
    });
    if (!resp.ok) throw new Error(`GET ${DA}/list/${ORG}: ${resp.status}`);
    // eslint-disable-next-line no-await-in-loop
    (await resp.json()).forEach((item) => names.push(item.name));
    token = resp.headers.get('da-continuation-token') || '';
  } while (token);
  return names;
}

function fail(problems) {
  problems.forEach((p) => console.error(`refused: ${p}`));
  process.exit(2);
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    fail([e.message]);
  }
  const {
    site, title, lang, theme, host,
  } = args;

  const existing = await orgSites();
  step(`DA org list (${existing.length} sites)`);
  const themes = readdirSync(join(ROOT, 'styles')).filter((f) => f.endsWith('.css'))
    .map((f) => f.slice(0, -4)).filter((f) => !BASE_STYLES.includes(f));
  const toml = readFileSync(join(ROOT, 'tools/workers/dbg-edge/wrangler.toml'), 'utf8');
  const problems = [
    ...checkSite(site, existing),
    ...checkTheme(theme, themes),
    ...(host ? checkHost(host, toml) : []),
  ];
  if (problems.length) fail(problems);
  step('checks');

  const src = `${DA}/source/${ORG}/${TEMPLATE_SITE}${TEMPLATE_FOLDER}`;
  const templates = await Promise.all(DOCUMENTS.map(async (d) => [d, await (await get(`${src}${d}.html`)).text()]));
  const sheet = await (await get(`${src}/metadata.json`)).json();
  step(`template read from DA (${DOCUMENTS.length} documents + metadata.json)`);

  const out = join(ROOT, 'tools/new-site/out', site);
  mkdirSync(join(out, 'content'), { recursive: true });
  const year = new Date().getFullYear();
  const media = new Set();
  const files = [];
  const write = (name, body) => {
    writeFileSync(join(out, name), body);
    files.push([name, Buffer.byteLength(body)]);
  };
  templates.forEach(([d, html]) => {
    mediaPaths(html).forEach((m) => media.add(m));
    write(`content${d}.html`, fillDocument(html, {
      title, lang, site, year,
    }));
  });
  write('content/metadata.json', `${JSON.stringify(fillMetadata(sheet, { lang, theme }), null, 2)}\n`);
  write('site-config.json', `${JSON.stringify(siteConfig({ site, host }), null, 2)}\n`);
  if (host) write('origins.diff', originsDiff(toml, { host, site }));

  const calls = callList({ site, documents: DOCUMENTS, media: [...media] });
  write('calls.json', `${JSON.stringify(calls, null, 2)}\n`);
  const md = [
    `# ${title} (${site}): calls that would create the site`,
    '',
    `Dry run of ${new Date().toISOString()}. Language ${lang}${theme ? `, theme ${theme}` : ''}${host ? `, host ${host}` : ''}.`,
    'Nothing below has been sent. Approve the list as a whole; calls 1 and 2 need admin rights on the org.',
    '',
    ...calls.map((c) => `${c.n}. \`${c.method} ${c.url}\`${c.body ? ` (body: ${c.body})` : ''}: ${c.what}`),
    '',
    '## Not API calls (a person)',
    '',
    ...(host ? [
      '- Worker: apply `origins.diff` (ORIGINS in tools/workers/dbg-edge/wrangler.toml) by pull request and deploy dbg-edge.',
      `- Cloudflare: add ${host} as a custom domain of the dbg-edge Worker (DNS record in the zone).`,
    ] : [`- No host given: the site runs on main--${site}--${ORG}.aem.page / .aem.live only.`]),
    '- Site config access: the admins of the site (access.admin) are set by whoever creates the config.',
    '- Replace the bracketed texts in DA before launch; remove `robots: noindex, nofollow` from metadata.json and the robots.txt Disallow from the site config at launch.',
    '',
  ].join('\n');
  write('calls.md', md);
  step(`plan written (${files.length} files)`);

  const total = Math.round(performance.now() - started);
  console.log(`dry run for ${site}: nothing was created; plan in ${relative(ROOT, out)}/`);
  files.forEach(([name, bytes]) => console.log(`  ${name.padEnd(24)} ${bytes} B`));
  console.log(`${calls.length} calls in calls.md (${media.size} media copies)`);
  timings.forEach(([name, ms]) => console.log(`  ${String(ms).padStart(5)} ms  ${name}`));
  console.log(`total ${total} ms`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
