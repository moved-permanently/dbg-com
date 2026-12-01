/**
 * New website, size S (order 89): the pure part of tools/new-site/new-site.mjs. Fills the DA site
 * template (/library/site-template in dbg-com) for a new site, builds its repoless site config on
 * the dbg-com code, the Worker's ORIGINS change and the numbered list of calls that would create
 * the site. Nothing here talks to a server. Unit tests: test/new-site.test.mjs.
 */

export const ORG = 'moved-permanently';
export const CODE = { owner: ORG, repo: 'dbg-com' };
export const TEMPLATE_SITE = 'dbg-com';
export const TEMPLATE_FOLDER = '/library/site-template';
/** the template's pages, as page paths of the new site (index is the home page) */
export const DOCUMENTS = ['/index', '/nav', '/footer', '/landing', '/article'];
const RESERVED = ['dbg-com', 'dbg-eurex'];
// main--<site>--moved-permanently is one DNS label of the aem.page host: 63 characters at most
const MAX_SITE = 63 - 'main----moved-permanently'.length;

const OPTIONS = {
  '--title': 'title', '--lang': 'lang', '--brand-theme': 'theme', '--host': 'host',
};

/** The command line: <site> --title "…" --lang de|en [--brand-theme <theme>] [--host <host>]. */
export function parseArgs(argv) {
  const args = {
    site: '', title: '', lang: '', theme: '', host: '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      if (!OPTIONS[a]) throw new Error(`unknown option ${a} (the kit only does a dry run)`);
      args[OPTIONS[a]] = String(argv[i + 1] ?? '').trim();
      i += 1;
    } else if (!args.site) {
      args.site = a.trim();
    } else {
      throw new Error(`unexpected argument ${a}`);
    }
  }
  if (!args.site) throw new Error('the site name is missing: new-site.mjs <site> --title "…" --lang de|en');
  if (!args.title) throw new Error('--title "<title>" is missing');
  if (!['de', 'en'].includes(args.lang)) throw new Error('--lang de|en is missing or not de/en');
  return args;
}

/** What is wrong with a new site name ([] when it may be created). */
export function checkSite(site, existing = []) {
  const s = String(site || '');
  const problems = [];
  if (!s) return ['the site name is empty'];
  if (s !== s.toLowerCase()) problems.push('site names are lowercase');
  if (!/^[a-z0-9-]+$/i.test(s) || !/^[a-z]/i.test(s) || /-$/.test(s) || s.includes('--')) {
    problems.push('letters, digits and single hyphens only, starting with a letter, not ending with a hyphen');
  }
  if (s.length > MAX_SITE) problems.push(`${MAX_SITE} characters at most (the aem.page host label)`);
  if (RESERVED.includes(s.toLowerCase())) problems.push(`${s} is reserved (the showcase's own sites)`);
  if (/^lh-/i.test(s)) problems.push('names starting with lh- belong to another project');
  if (existing.map((e) => String(e).toLowerCase()).includes(s.toLowerCase())) {
    problems.push(`${s} already exists in the DA org ${ORG}`);
  }
  return problems;
}

/** What is wrong with the new host ([] when fine): a plain host name, not yet in ORIGINS. */
export function checkHost(host, originsText = '') {
  if (!/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(String(host || ''))) {
    return [`${host} is not a host name (e.g. venture.goeslive.today, no https://)`];
  }
  return new RegExp(`(^|[",])${host.replaceAll('.', '\\.')}=`).test(originsText)
    ? [`${host} is already in the Worker's ORIGINS`] : [];
}

/** What is wrong with the theme ([] when none is asked for or the code has styles/<theme>.css). */
export function checkTheme(theme, available = []) {
  if (!theme || available.includes(theme)) return [];
  return [`the code has no styles/${theme}.css (themes: ${available.join(', ') || 'none'})`];
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));

const TEMPLATE_MEDIA = `https://content.da.live/${ORG}/${TEMPLATE_SITE}/`;

// the words a visitor reads that are not author placeholders, in German
const GERMAN = [
  ['<a href="/">EN</a>', '<a href="/">DE</a>'],
  ['<li>Search<ul>', '<li>Suchen<ul>'],
  ['<li>Menu</li>', '<li>Menü</li>'],
  ['>LEARN MORE<', '>MEHR ERFAHREN<'],
  ['>Back to top<', '>Nach oben<'],
];

/**
 * A template document for the new site: brand, year and home title filled in, the visitor words
 * in the site language, images from the new site's DA media. Other [placeholders] stay for authors.
 */
export function fillDocument(html, {
  title, lang, site, year,
}) {
  const brand = escapeHtml(title);
  let out = String(html)
    .replaceAll('[Brand name – links to the home page]', brand)
    .replaceAll('[Brand name]', brand)
    .replaceAll('[Brand]', brand)
    .replaceAll('[Home page title, 60 characters at most]', brand)
    .replaceAll('[Year]', String(year))
    .replaceAll(TEMPLATE_MEDIA, `https://content.da.live/${ORG}/${site}/`)
    // the template's own Lang row (its preview in dbg-com is English): the new site's
    // metadata.json sets the language, for every page
    .replace(/<div><div>\s*lang\s*<\/div><div>[^<]*<\/div><\/div>/gi, '');
  if (lang === 'de') GERMAN.forEach(([en, de]) => { out = out.replaceAll(en, de); });
  return out;
}

/** The template media a document uses (paths in the template site's DA), once each. */
export function mediaPaths(html) {
  const re = new RegExp(`${TEMPLATE_MEDIA.replaceAll('.', '\\.')}([^"'?#\\s)]+)`, 'g');
  return [...new Set([...String(html).matchAll(re)].map((m) => `/${m[1]}`))];
}

/** The new site's metadata sheet: the template's rows with the language (and theme) set. */
export function fillMetadata(sheet, { lang, theme }) {
  return {
    ...sheet,
    data: (sheet.data || []).map((row) => ({ ...row, lang, ...(theme ? { theme } : {}) })),
  };
}

/** The site config of a repoless site on the dbg-com code (like dbg-eurex), dark until launch. */
export function siteConfig({ site, host }) {
  const config = {
    code: {
      owner: CODE.owner,
      repo: CODE.repo,
      source: { type: 'github', url: `https://github.com/${CODE.owner}/${CODE.repo}` },
    },
    content: { source: { type: 'markup', url: `https://content.da.live/${ORG}/${site}` } },
    robots: { txt: 'User-agent: *\nDisallow: /\n' },
  };
  if (host) config.cdn = { prod: { host } };
  return config;
}

/** The Worker change for a new host: the ORIGINS line of wrangler.toml with the host appended. */
export function originsDiff(toml, { host, site }) {
  const lines = String(toml).split('\n');
  const i = lines.findIndex((l) => /^ORIGINS\s*=\s*".*"\s*$/.test(l));
  if (i < 0) throw new Error('no ORIGINS line in wrangler.toml');
  const old = lines[i];
  const next = old.replace(/"\s*$/, `,${host}=main--${site}--${ORG}.aem.live"`);
  const file = 'tools/workers/dbg-edge/wrangler.toml';
  return [`--- a/${file}`, `+++ b/${file}`, `@@ -${i + 1} +${i + 1} @@`, `-${old}`, `+${next}`, ''].join('\n');
}

const pagePath = (p) => (p === '/index' ? '/' : p);

/**
 * The calls that would create the site, in order: site config and query index (admin rights),
 * media copies and documents in DA, then preview and publish (the metadata sheet first).
 */
export function callList({ site, documents = DOCUMENTS, media = [] }) {
  const admin = `https://admin.hlx.page/config/${ORG}/sites/${site}`;
  const da = 'https://admin.da.live';
  const calls = [
    {
      method: 'PUT', url: `${admin}.json`, body: 'site-config.json', what: 'create the site config (repoless, dbg-com code, DA content)',
    },
    {
      method: 'PUT', url: `${admin}/content/query.yaml`, body: 'helix-query.yaml of the code repo (text/yaml)', what: 'the query index definition, as for dbg-com and dbg-eurex',
    },
    ...media.map((m) => ({
      method: 'POST', url: `${da}/copy/${ORG}/${TEMPLATE_SITE}${m}`, body: `form: destination=/${ORG}/${site}${m}`, what: `copy the image ${m.split('/').pop()} from the template`,
    })),
    ...documents.map((d) => ({
      method: 'POST', url: `${da}/source/${ORG}/${site}${d}.html`, body: `form: data=content${d}.html (text/html)`, what: `create the document ${pagePath(d)}`,
    })),
    {
      method: 'POST', url: `${da}/source/${ORG}/${site}/metadata.json`, body: 'form: data=content/metadata.json (application/json)', what: 'create the site metadata sheet (noindex, language)',
    },
  ];
  const paths = ['/metadata.json', ...documents.map(pagePath)];
  ['preview', 'live'].forEach((stage) => paths.forEach((p) => calls.push({
    method: 'POST',
    url: `https://admin.hlx.page/${stage}/${ORG}/${site}/main${p === '/' ? '/' : p}`,
    body: '',
    what: `${stage === 'preview' ? 'preview' : 'publish'} ${p}`,
  })));
  return calls.map((c, i) => ({ n: i + 1, ...c }));
}
