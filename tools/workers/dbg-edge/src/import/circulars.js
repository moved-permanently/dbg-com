/**
 * Eurex circulars on the showcase (order 203): an import plan copies the circulars (and
 * newsflashes) our two circulars lists show from the last 12 months, and each new one, from
 * www.eurex.com and publishes each on dbg-eurex under www's own path (lower-cased the way
 * showcaseUrl is: news.js showcasePath), the German twin under its own (www gives it its own id;
 * the twins share the circular's number). Plan 9600 (announcements.js) is the model.
 *
 * The page has the blocks the first Eurex batch's circular page has (/ex-en/find/circulars/
 * circular-5789576): breadcrumb, the Find sub-navigation, the topline (www's date, "Eurex"), the
 * title and teaser, the text with its tables as table blocks (www's "Further information" table:
 * recipients, contact, authorized by), further-information with the attachments as links to www
 * (the PDFs stay www's files), and the footer teaser of the www page; then plan 9600's source line
 * in the page language and the default share image. Pure functions; the plan: circular-plan.js.
 * Tests: test/circulars.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { sanitizeHtml } from '../api/page-content.js';
import { decode } from '../api/text.js';
import { showcasePath } from '../api/news.js';
import { announcementDate } from './announcements.js';

const WWW = 'https://www.eurex.com';
const SHARE_IMAGE = '/default-meta-image.png';

/** the two lists: { lang, path, title, home, find, findTitle, sub (the Find sub-navigation) } */
export const CIRCULAR_LISTS = [
  {
    lang: 'en',
    path: '/ex-en/find/circulars',
    title: 'Circulars & Newsflashes',
    home: '/ex-en',
    find: '/ex-en/find',
    sub: [
      [`${WWW}/ex-en/find/newsletter-subscription`, 'Newsletter Subscription'],
      [`${WWW}/ex-en/find/circulars-newsflashes-subscription`, 'Circulars & Newsflashes Subscription'],
      [`${WWW}/ex-en/find/subscriptions`, 'Corporate Action Information Subscription'],
      ['/ex-en/find/circulars', 'Circulars & Newsflashes'],
      ['/ex-en/find/news-center', 'News Center'],
      ['/ex-en/find/forum', 'Derivatives Forum Frankfurt 2027'],
      ['/ex-en/find/contact-us', 'Contact us'],
      ['/ex-en/find/about-us', 'About us'],
      ['/ex-en/find/asia-markets-hub', 'Asia Markets Hub'],
      ['/ex-en/find/us-markets-hub', 'U.S. Markets Hub'],
    ],
  },
  {
    lang: 'de',
    path: '/ex-de/ressourcen/rundschreiben',
    title: 'Rundschreiben & Mailings',
    home: '/ex-de',
    find: '/ex-de/ressourcen',
    sub: [
      ['/ex-de/ressourcen/subskriptionen', 'Corporate Action Information Subskription'],
      ['/ex-de/ressourcen/rundschreiben-newsflashes-abonnieren', 'Rundschreiben & Newsflashes abonnieren'],
      ['/ex-de/ressourcen/rundschreiben', 'Rundschreiben & Mailings'],
      ['/ex-de/ressourcen/news', 'News'],
      ['/ex-de/ressourcen/media', 'Webcasts & Videos'],
      ['/ex-de/ressourcen/publikationen', 'Publikationen'],
      ['/ex-de/ressourcen/formulare', 'Formulare'],
      ['/ex-de/ressourcen/veranstaltungen', 'Veranstaltungen'],
      ['/ex-de/ressourcen/webcast-replays', 'Webcasts on demand'],
      ['/ex-de/ressourcen/forums', 'Derivatives Forum'],
      ['/ex-de/ressourcen/kontakte-de', 'Kontakte und Lokationen'],
      ['/ex-de/ressourcen/training', 'Training'],
      ['/ex-de/ressourcen/ueber-uns', 'Über uns'],
    ],
  },
];

/** { lang, list } of a circular's path (one segment under one of our lists), else null */
export function circularKind(path) {
  const p = String(path || '');
  const list = CIRCULAR_LISTS.find((l) => p.startsWith(`${l.path}/`));
  if (!list) return null;
  return /^[a-z0-9-]+$/.test(p.slice(list.path.length + 1)) ? { lang: list.lang, list } : null;
}

/** our path of a circular's www.eurex.com URL (as showcaseUrl has it), else null */
export function circularPathOf(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host !== 'www.eurex.com') return null;
  const at = showcasePath(url);
  return at && circularKind(at.path) ? at.path : null;
}

/**
 * the most bytes a kept PDF may have (order 203b): a D1 row holds at most 2,000,000 bytes; a
 * larger attachment stays a link to www (counted as too large)
 */
export const MAX_PDF_BYTES = 1950000;

/** where a list's kept attachment PDFs are served (order 203b): files/ under the list */
export const circularFilePrefix = (lang) => `${(CIRCULAR_LISTS.find((l) => l.lang === lang)
  || CIRCULAR_LISTS[0]).path}/files/`;

/**
 * our path of a circular's attachment PDF on www.eurex.com
 * (/resource/blob/<id>/<hash>/data/<name>.pdf): files/<id>/<name> under the circular's list, the
 * name's other characters as one -; else null
 */
export function circularFilePath(url, lang) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname.toLowerCase() !== 'www.eurex.com') return null;
  let pathname;
  try {
    pathname = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  const m = /^\/resource\/blob\/(\d+)\/[^/]+\/data\/([^/]+\.pdf)$/i.exec(pathname);
  if (!m) return null;
  return `${circularFilePrefix(lang)}${m[1]}/${m[2].replace(/[^A-Za-z0-9._-]+/g, '-')}`;
}

/** the raster pictures a copy keeps (order 207), by extension; no SVG (it could carry script) */
const PICTURE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

/**
 * our path of an in-text picture on www.eurex.com (order 207,
 * /resource/blob/<id>/<hash>/data/<name>.<jpg|jpeg|png|gif|webp>): files/<id>/<name> under the
 * circular's list, the name's other characters as one -, the extension lower case; else null
 */
export function circularPicturePath(url, lang) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname.toLowerCase() !== 'www.eurex.com') return null;
  let pathname;
  try {
    pathname = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  const m = /^\/resource\/blob\/(\d+)\/[^/]+\/data\/([^/]+)\.([A-Za-z]+)$/.exec(pathname);
  if (!m || !PICTURE_EXTENSIONS.includes(m[3].toLowerCase())) return null;
  const stem = m[2].replace(/[^A-Za-z0-9._-]+/g, '-');
  return `${circularFilePrefix(lang)}${m[1]}/${stem}.${m[3].toLowerCase()}`;
}

/** the content type of a picture's bytes (JPEG, PNG, GIF, WebP), else null */
export function pictureType(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : null;
  if (!b || b.length < 4) return null;
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'image/png';
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif';
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const IMG = /<img\b[^>]*>/g;
const attrOf = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`).exec(tag) || [])[1];
const unAmp = (v) => String(v ?? '').replace(/&amp;/g, '&');
const isWww = (src) => {
  try {
    return /(^|\.)eurex\.com$/i.test(new URL(src).hostname);
  } catch {
    return false;
  }
};

/** the distinct www.eurex.com pictures of a page (order 207): their src, &amp; read as & */
export function circularPictures(html) {
  const found = [];
  (String(html || '').match(IMG) || []).forEach((tag) => {
    const src = unAmp(attrOf(tag, 'src'));
    if (src && isWww(src) && !found.includes(src)) found.push(src);
  });
  return found;
}

/**
 * a page with its pictures as kept (order 207; www URL -> our URL, or null when given up): a kept
 * one points to our copy; one given up is a link to www with its alt text, or left out when it is
 * decorative (alt ""), so no picture loads from www; pictures not in `kept` as they are
 */
export function withPictureCopies(html, kept) {
  const doc = String(html ?? '');
  if (!kept?.size) return doc;
  let changed = false;
  const out = doc.replace(IMG, (tag) => {
    const src = unAmp(attrOf(tag, 'src'));
    if (!kept.has(src)) return tag;
    changed = true;
    const ours = kept.get(src);
    if (ours) return tag.replace(/\ssrc="[^"]*"/, ` src="${ours.replace(/&/g, '&amp;')}"`);
    const alt = attrOf(tag, 'alt');
    return alt ? `<a href="${src.replace(/&/g, '&amp;')}">${alt}</a>` : '';
  });
  return changed ? out.replace(/<p>\s*<\/p>/g, '') : doc;
}

const THEME_ROW = '<div><div>Theme</div><div>eurex</div></div>';

/**
 * a stored copy with the Eurex theme in its metadata (order 203b: the pilot's copies of page
 * version 1 had none), after the share image as circularPage writes it; once
 */
export function withEurexTheme(html) {
  const doc = String(html || '');
  if (doc.includes('<div>Theme</div>') || !doc.includes('<div class="metadata">')) return doc;
  const image = `<div><div>Image</div><div>${SHARE_IMAGE}</div></div>`;
  return doc.includes(`<div class="metadata">${image}`)
    ? doc.replace(`<div class="metadata">${image}`, `<div class="metadata">${image}${THEME_ROW}`)
    : doc.replace('<div class="metadata">', `<div class="metadata">${THEME_ROW}`);
}

/** a stored page with our copy's link for each kept PDF (www URL -> our path), in href only */
export function withPdfLinks(html, kept) {
  let out = String(html || '');
  (kept || new Map()).forEach((ours, www) => {
    [www, www.replace(/&/g, '&amp;')].forEach((form) => { out = out.split(`href="${form}"`).join(`href="${ours}"`); });
  });
  return out;
}

/**
 * the attachment PDFs' figures (order 203b): rows of circular_files { state: copied | failed |
 * large | pending, size, tries }; failed counts every failed one, left the ones still to copy (a
 * failed one tried again too, as the circulars count it); bytes the copies kept
 */
export function pdfCounts(rows, { maxTries = 3 } = {}) {
  const list = rows || [];
  const of = (state) => list.filter((r) => r.state === state);
  const retry = of('failed').filter((r) => (r.tries || 0) < maxTries).length;
  return {
    total: list.length,
    copied: of('copied').length,
    failed: of('failed').length,
    left: of('pending').length + retry,
    large: of('large').length,
    bytes: of('copied').reduce((n, r) => n + (Number(r.size) || 0), 0),
  };
}

/** the circular's number ("083/2026" from "083/2026: …" or "Eurex Circular 083/26 …"), else null */
export function circularNumber(text) {
  const t = String(text || '');
  const list = /^\s*(\d{3})\/(\d{4})\b/.exec(t);
  if (list) return `${list[1]}/${list[2]}`;
  const page = /\b(?:Circular|Rundschreiben)\s+(\d{3})\/(\d{2})\b/i.exec(t);
  return page ? `${page[1]}/20${page[2]}` : null;
}

/** www's date line ("Dec 01, 2026", "30. Nov. 2026") as an ISO date, else null */
export const circularDate = (text) => announcementDate(text);

const textOf = (h) => decode(String(h || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const absolute = (href) => {
  try {
    return new URL(decode(href), WWW).href;
  } catch {
    return null;
  }
};

/** the inner HTML of the first element with class `cls` (balanced on its own tag), or null */
function innerOf(html, cls, tag = 'div') {
  const m = new RegExp(`<${tag}\\b[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`).exec(html);
  if (!m) return null;
  const start = m.index + m[0].length;
  const re = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'g');
  re.lastIndex = start;
  let depth = 1;
  let t = re.exec(html);
  while (t) {
    depth += t[0][1] === '/' ? -1 : 1;
    if (!depth) return html.slice(start, t.index);
    t = re.exec(html);
  }
  return null;
}

/**
 * www's circular page: { title, dateLine, date, teaser, body (HTML), attachments [{ href, text }],
 * attachmentsHeading, footer { tagline, heading, text, href, cta } | null }; null for none
 */
export function parseCircular(html) {
  const page = String(html || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const h1 = /<h1[^>]*class="[^"]*dbx-article-header__heading[^"]*"[^>]*>([\s\S]*?)<\/h1>/.exec(page);
  const body = innerOf(page, 'dbx-richtext');
  if (!h1 || body === null) return null;
  const dateLine = textOf((/dbx-tagline-date__topline"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/.exec(page) || [])[1]);
  const aside = innerOf(page, 'dbx-linklist', 'aside') || '';
  const attachments = [...aside.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map(([, href, text]) => ({ href: absolute(href), text: textOf(text) }))
    .filter((a) => a.href && a.text);
  const teaserBox = innerOf(page, 'dbx-footer-teaser') || '';
  const cta = /class="space-cta"[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(teaserBox);
  const heading = textOf((/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(teaserBox) || [])[1]);
  return {
    title: textOf(h1[1]),
    dateLine,
    date: circularDate(dateLine),
    teaser: textOf(innerOf(page, 'dbx-article-header__teaser-text')),
    body,
    attachments,
    attachmentsHeading: textOf((/dbx-linklist__heading"[^>]*>([\s\S]*?)<\//.exec(aside) || [])[1]) || null,
    footer: heading && cta ? {
      tagline: textOf(innerOf(teaserBox, 'dbx-tagline') || '') || null,
      heading,
      text: textOf(innerOf(teaserBox, 'dbx-card__short-text') || ''),
      href: absolute(cta[1]),
      cta: textOf(cta[2]),
    } : null,
  };
}

const block = (name, rows) => `<div class="${name}">${rows.map((cells) => `<div>${cells.map((c) => `<div>${c}</div>`).join('')}</div>`).join('')}</div>`;
const unwrapP = (cell) => cell.trim().replace(/^<p>([\s\S]*)<\/p>$/, '$1').trim();

/** www's text, sanitized: paragraphs split at its double line breaks, tables as table blocks */
function bodyOf(html, base) {
  const clean = sanitizeHtml(html, base)
    .replace(/<p>([\s\S]*?)<\/p>/g, (_, inner) => inner.split(/(?:\s*<br>\s*){2,}/)
      .map((part) => part.replace(/^(\s*<br>\s*)+|(\s*<br>\s*)+$/g, '').trim())
      .filter(Boolean)
      .map((part) => `<p>${part}</p>`)
      .join('\n'))
    .replace(/<p>\s*<\/p>/g, '');
  return clean.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/g, (_, inner) => {
    const rows = [...inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
      .map(([, tr]) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map(([, c]) => unwrapP(c)))
      .filter((cells) => cells.length);
    return rows.length ? block('table', rows) : '';
  }).trim();
}

const dateIn = (date, lang) => new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
  timeZone: 'Europe/Berlin', day: lang === 'de' ? '2-digit' : 'numeric', month: lang === 'de' ? '2-digit' : 'short', year: 'numeric',
}).format(date);

/**
 * the generated page of a list item and its www page: { path, title, description, published,
 * number, attachments, html }; throws when the item is no circular or the page shows none
 */
export function circularPage({
  item, html, now = new Date(), files = new Map(),
}) {
  const path = circularPathOf(item.url);
  const kind = path && circularKind(path);
  if (!kind) throw new ApiError(400, 'refused', `${item.url} is not a Eurex circular`);
  const parsed = parseCircular(html);
  if (!parsed) throw new ApiError(502, 'source', `${item.url} shows no circular (no title or text)`);
  const L = kind.list;
  const title = parsed.title || item.title || '';
  const description = parsed.teaser || title;
  const breadcrumb = block('breadcrumb', [[`<ul><li><a href="${L.home}">Eurex</a></li><li><a href="${L.find}">Find</a></li>`
    + `<li><a href="${L.path}">${esc(L.title)}</a></li><li>${esc(title)}</li></ul>`]]);
  const sub = block('sub-navigation', [[`<ul><li><p><a href="${L.find}">Find</a></p><ul>${L.sub
    .map(([href, text]) => `<li><a href="${href}">${esc(text)}</a></li>`).join('')}</ul></li></ul>`]]);
  const topline = block('topline', [[`<p>${esc(parsed.dateLine)}</p><p>Eurex</p>`]]);
  const attachments = parsed.attachments.length
    ? block('further-information', [[`<h2>${esc(parsed.attachmentsHeading || (kind.lang === 'de' ? 'Weitere Informationen' : 'Further information'))}</h2>`
      // order 203b: our copy of a kept PDF, else www
      + `<ul>${parsed.attachments.map((a) => `<li><a href="${esc(files.get(a.href) || a.href)}">${esc(a.text)}</a></li>`).join('')}</ul>`]])
    : '';
  const source = kind.lang === 'de'
    ? `Quelle: <a href="${esc(item.url)}">www.eurex.com</a> (Original-Rundschreiben), automatisch übernommen am ${dateIn(now, 'de')}`
    : `Source: <a href="${esc(item.url)}">www.eurex.com</a> (original circular), copied automatically on ${dateIn(now, 'en')}`;
  // order 203b: the Eurex theme, as every Eurex page has it (body.eurex, styles/eurex.css)
  const meta = block('metadata', [['Image', SHARE_IMAGE], ['Theme', 'eurex'], ['Title', esc(title)], ['Description', esc(description)]]);
  const f = parsed.footer;
  const teaser = f ? block('teaser shapes', [[`${f.tagline ? `<p>${esc(f.tagline)}</p>` : ''}<h2>${esc(f.heading)}</h2>`
    + `${f.text ? `<p>${esc(f.text)}</p>` : ''}<p><strong><a href="${esc(f.href)}">${esc(f.cta)}</a></strong></p>`]]) : '';
  const sections = [
    [
      breadcrumb, sub, topline, `<h1>${esc(title)}</h1>`, parsed.teaser ? `<p>${esc(parsed.teaser)}</p>` : '',
      bodyOf(parsed.body, item.url), attachments, `<p class="circular-source">${source}</p>`, meta,
    ].filter(Boolean).join('\n'),
    teaser,
  ].filter(Boolean);
  return {
    path,
    title,
    description,
    published: parsed.date,
    number: circularNumber(parsed.teaser) || circularNumber(item.title),
    attachments: parsed.attachments.map((a) => a.href),
    // the attachment PDFs the plan keeps (order 203b)
    pdfs: parsed.attachments.map((a) => a.href).filter((href) => circularFilePath(href, kind.lang)),
    html: `<!DOCTYPE html>
<html><head><title>${esc(title)}</title></head><body><header></header><main>
${sections.map((s) => `<div>${s}</div>`).join('\n')}
</main><footer></footer></body></html>`,
  };
}

/**
 * which items a run takes: { take: [{ ...item, path }], total, copied, exists, released, failed,
 * left }; `done` maps a path to its state (copied, exists, released, failed: tried too often,
 * retry: failed, tried again). The retries first, then the items not taken yet, newest first by
 * date over both lists, at most perRun; the cap (the pilot) counts every item ever taken, so a
 * retry does not use it up.
 */
export function circularTodo(items, done, { perRun = 25, cap = null } = {}) {
  const seen = new Set();
  const all = [];
  (items || []).forEach((item) => {
    const path = circularPathOf(item.url);
    if (!path || seen.has(path)) return;
    seen.add(path);
    all.push({ ...item, path });
  });
  const count = (state) => all.filter((x) => done.get(x.path) === state).length;
  const copied = count('copied');
  const exists = count('exists');
  const released = count('released');
  const failed = count('failed') + count('retry');
  const used = copied + exists + released + failed;
  const newest = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));
  const retries = all.filter((x) => done.get(x.path) === 'retry').sort(newest).slice(0, perRun);
  const room = Math.max(0, Math.min(perRun - retries.length, cap === null ? Infinity : cap - used));
  const take = [...retries, ...all.filter((x) => !done.has(x.path)).sort(newest).slice(0, room)];
  // left: what is still to copy, a retry too (as plan 9600 counts it); failed: also the retries
  return {
    take, total: all.length, copied, exists, released, failed, left: all.length - used + count('retry'),
  };
}
