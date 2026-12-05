/**
 * The nightly content health check (order 102), the pure part: what is wrong with one page's
 * served HTML, where its internal links are checked, and the job summary. The runner is
 * tools/health/nightly.mjs, the workflow .github/workflows/nightly-health.yaml.
 * Unit tests: test/health-checks.test.mjs.
 */
import { servedLang } from '../smoke/checks.mjs';
import { FILES_PREFIX } from '../workers/dbg-edge/src/import/suspension-store.js';
import { circularFilePrefix } from '../workers/dbg-edge/src/import/circulars.js';

export const CHECKS = ['status', 'h1', 'about-error', 'www-media', 'links', 'lang'];
/** at least this long between two requests (one at a time) */
export const SPACING_MS = 250;

export const SITES = {
  dbg: { live: 'https://main--dbg-com--moved-permanently.aem.live', brand: 'https://deutsche-boerse.goeslive.today' },
  eurex: { live: 'https://main--dbg-eurex--moved-permanently.aem.live', brand: 'https://eurex.goeslive.today' },
};
const WWW = /^https?:\/\/(www\.)?(deutsche-boerse|eurex)\.com\//i;
const decode = (s) => String(s).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** the h1 elements of the served HTML (header and footer are loaded later, so this is the page's own) */
export const h1Count = (html) => (String(html).match(/<h1[\s>]/gi) || []).length;

/** images whose source failed when the content was made (src or srcset "about:error") */
export const aboutErrors = (html) => (String(html).match(/about:error/g) || []).length;

/** images and media served from www (img, source, video, audio, poster, og:image, CSS backgrounds) */
export function wwwMedia(html) {
  const src = String(html);
  const urls = [];
  const add = (u) => { const v = decode(u).trim(); if (WWW.test(v)) urls.push(v); };
  src.replace(/<(?:img|source|video|audio|track)\b[^>]*>/gi, (tag) => {
    tag.replace(/\b(?:src|poster|data-src)\s*=\s*["']([^"']+)["']/gi, (a, u) => add(u));
    tag.replace(/\bsrcset\s*=\s*["']([^"']+)["']/gi, (a, set) => set.split(',').forEach((part) => add(part.trim().split(/\s+/)[0])));
    return tag;
  });
  src.replace(/<meta\b(?=[^>]*property=["']og:image["'])[^>]*content=["']([^"']+)["'][^>]*>/gi, (a, u) => add(u));
  src.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi, (a, u) => add(u));
  return [...new Set(urls)];
}

/** the href of every link in the main area, as written */
export function mainLinks(html) {
  const main = /<main[\s>][\s\S]*?<\/main>/i.exec(String(html))?.[0] || '';
  return [...main.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']*)["']/gi)].map((m) => decode(m[1]));
}

const siteOfHost = (host) => Object.entries(SITES).find(([, s]) => new URL(s.live).host === host || new URL(s.brand).host === host)?.[0];
/**
 * the files an import plan keeps as they are, which the Worker serves on each site's own host
 * (src/index.js routes them with these prefixes): the group's daily notice PDF (order 204,
 * FILES_PREFIX) and the Eurex circulars' attachment PDFs (order 208, circularFilePrefix en and de)
 */
export const KEPT_FILES = {
  dbg: [FILES_PREFIX],
  eurex: [circularFilePrefix('en'), circularFilePrefix('de')],
};

// the Worker's routes on the public hosts: the APIs, /_overlay and /_archive, and the
// site's kept files
const workerRoute = (path, site) => path.startsWith('/api/') || path.startsWith('/_')
  || (KEPT_FILES[site] || []).some((prefix) => path.startsWith(prefix));

/**
 * where an internal link is checked: aem.live for pages and media (also when written on the
 * brand host), the brand host for the Worker's routes (/api/*, /_*, the site's kept files,
 * KEPT_FILES); null for anchors, mailto,
 * tel and external links
 */
export function linkTarget(href, from) {
  const raw = String(href || '').trim();
  if (!raw || raw.startsWith('#') || /^(mailto|tel|javascript|data):/i.test(raw)) return null;
  let url;
  try {
    url = new URL(raw, from);
  } catch (e) {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const site = siteOfHost(url.host);
  if (!site) return null;
  const base = workerRoute(url.pathname, site) ? SITES[site].brand : SITES[site].live;
  return `${base}${url.pathname}${url.search}`;
}

const folderOf = (path) => /^\/([a-z]+-(de|en))(?:\/|$)/.exec(path || '');

/** null when the page's language matches its folder, else why not */
export function langMismatch(html, path, hostname) {
  const folder = folderOf(path);
  if (!folder) return null;
  const served = String(servedLang(html, path, hostname) || '').toLowerCase().split('-')[0];
  return served === folder[2] ? null : `the page says ${served || 'nothing'}, its folder /${folder[1]}/ ${folder[2]}`;
}

/** the problems of one page (links are checked across pages, see the runner): [{ check, detail }] */
export function pageProblems({
  status, html, path, url, finalUrl,
}) {
  if (status !== 200) return [{ check: 'status', detail: String(status) }];
  const problems = [];
  const h1 = h1Count(html);
  if (h1 !== 1) problems.push({ check: 'h1', detail: `${h1} h1 (one expected)` });
  const errors = aboutErrors(html);
  if (errors) problems.push({ check: 'about-error', detail: `${errors} about:error` });
  const media = wwwMedia(html);
  if (media.length) problems.push({ check: 'www-media', detail: `${media.length} from www: ${media.slice(0, 3).join(' ')}` });
  const lang = langMismatch(html, path, new URL(finalUrl || url).hostname);
  if (lang) problems.push({ check: 'lang', detail: lang });
  return problems;
}

const brokenLink = (l) => l.error || l.status >= 400;
const MAX_ROWS = 100;

/** the language folders of both brands; a whole run must reach each of them (order 151) */
export const FOLDERS = ['/dbg-de', '/dbg-en', '/ex-de', '/ex-en'];

/** pages per language folder: { '/dbg-de': n, …, other: n } */
export function folderCounts(pages) {
  const counts = Object.fromEntries([...FOLDERS, 'other'].map((f) => [f, 0]));
  pages.forEach((p) => {
    const folder = FOLDERS.find((f) => p.path === f || p.path.startsWith(`${f}/`));
    counts[folder || 'other'] += 1;
  });
  return counts;
}

/**
 * the job summary: { broken, counts (failing pages per check, broken links), folders, markdown };
 * requireFolders (a whole run, not --limit): a language folder without pages is broken too
 */
export function summarize({ pages, links }, { requireFolders = false } = {}) {
  const counts = Object.fromEntries(CHECKS.map((c) => [c, 0]));
  const folders = folderCounts(pages);
  const empty = requireFolders ? FOLDERS.filter((f) => !folders[f]) : [];
  pages.forEach((p) => [...new Set(p.problems.map((x) => x.check))].forEach((c) => { counts[c] += 1; }));
  const broken = links.filter(brokenLink);
  counts.links = broken.length;
  const failing = pages.filter((p) => p.problems.length);
  const redirected = pages.filter((p) => p.redirectedTo);
  const more = (n) => (n > MAX_ROWS ? [`… and ${n - MAX_ROWS} more (see the report artifact)`] : []);
  const lines = [
    '| Check | Failing |',
    '|---|---|',
    `| Pages checked | ${pages.length} |`,
    ...FOLDERS.map((f) => `| Pages in ${f} | ${folders[f]} |`),
    `| Links checked | ${links.length} |`,
    ...CHECKS.map((c) => `| ${c} | ${counts[c]} |`),
  ];
  if (empty.length) lines.push('', ...empty.map((f) => `**No pages in ${f}**: its query index answered none.`));
  if (failing.length) {
    lines.push('', '### Failing pages', '', '| Page | Problems |', '|---|---|',
      ...failing.slice(0, MAX_ROWS).map((p) => `| [${p.path}](${p.url}) | ${p.problems.map((x) => `${x.check}: ${x.detail}`).join('; ')} |`),
      ...more(failing.length));
  }
  if (broken.length) {
    lines.push('', '### Broken links', '', '| Link | Status | Linked from |', '|---|---|---|',
      ...broken.slice(0, MAX_ROWS).map((l) => `| ${l.url} | ${l.error || l.status} | ${l.from.slice(0, 5).join(', ')}${l.from.length > 5 ? ` and ${l.from.length - 5} more` : ''} |`),
      ...more(broken.length));
  }
  lines.push('', `Redirected (not counted as broken): ${redirected.length}`);
  return {
    broken: failing.length > 0 || broken.length > 0 || empty.length > 0,
    counts,
    folders,
    markdown: lines.join('\n'),
  };
}
