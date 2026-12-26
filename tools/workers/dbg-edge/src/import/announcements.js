/**
 * IR announcement details on the showcase (order 167): an import plan copies the detail page of
 * every item the three IR lists show (ad-hoc, voting rights notifications, other regulatory
 * announcements; DE and EN) from www.deutsche-boerse.com and publishes it under the path the list
 * item points to on www, lower-cased the way showcaseUrl is (news.js showcasePath). At Deutsche
 * Börse these come from a disclosure service, not from editors: a new item in the list gets its
 * page without anybody touching it.
 *
 * What is kept is what www shows: the title, www's date line, the summary (text-highlight) and the
 * text with its tables (www's detailText, sanitized by page-content.js: text markup, links, tables;
 * no scripts, styles or attributes beyond href), tables as the site's table blocks as the
 * hand-imported notices have them, links absolute to www (attached PDFs stay www's files). Then the
 * IR breadcrumb, the source line in the page language, and the metadata (Template announcement,
 * lang, Description from the first sentence, the IR sidebar contact). Since order 190 the page ends
 * with the IR sign-up teaser www shows above its footer, as the IR pages of the site have it.
 * Pure functions; the plan's reading and writing: announcement-plan.js.
 * Tests: test/announcements.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { sanitizeHtml, plainText } from '../api/page-content.js';
import { decode } from '../api/text.js';
import { showcasePath } from '../api/news.js';

const DE = { home: '/dbg-de', ir: 'Investor Relations', hub: ['/dbg-de/investor-relations/mitteilungen-und-services', 'Mitteilungen & Services'] };
const EN = { home: '/dbg-en', ir: 'Investor Relations', hub: ['/dbg-en/investor-relations/announcements-and-services', 'Announcements & Services'] };

/** the three lists in both languages: { source, lang, path, title } */
export const ANNOUNCEMENT_LISTS = [
  ['dbg-ad-hoc', 'de', 'ad-hoc-meldungen', 'Ad-hoc-Meldungen'],
  ['dbg-ad-hoc', 'en', 'ad-hoc-announcements', 'Ad-hoc Announcements'],
  ['dbg-voting-rights', 'de', 'stimmrechtsmitteilungen', 'Stimmrechtsmitteilungen'],
  ['dbg-voting-rights', 'en', 'notifications-of-major-holdings', 'Notifications of Major Holdings'],
  ['dbg-regulatory', 'de', 'sonstige-regulatorische-meldungen', 'Sonstige regulatorische Meldungen'],
  ['dbg-regulatory', 'en', 'other-regulatory-announcements', 'Other Regulatory Announcements'],
].map(([source, lang, name, title]) => ({
  source, lang, path: `${(lang === 'de' ? DE : EN).hub[0]}/${name}`, title,
}));

/** { source, lang, list } of a detail path (one segment under a list), else null */
export function announcementKind(path) {
  const p = String(path || '');
  const list = ANNOUNCEMENT_LISTS.find((l) => p.startsWith(`${l.path}/`));
  if (!list) return null;
  const rest = p.slice(list.path.length + 1);
  if (!/^[a-z0-9-]+$/.test(rest)) return null;
  return { source: list.source, lang: list.lang, list };
}

const OWN_HOSTS = ['deutsche-boerse.goeslive.today', 'main--dbg-com--moved-permanently.aem.page',
  'main--dbg-com--moved-permanently.aem.live'];

/**
 * the copy's path of what an editor pastes (order 167b): the showcase, aem.page or aem.live URL,
 * www's URL (lower-cased as showcaseUrl), or a path; null when it is no IR announcement detail
 */
export function announcementPathOf(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  let url;
  try {
    url = new URL(text, 'https://www.deutsche-boerse.com');
  } catch {
    return null;
  }
  const own = OWN_HOSTS.includes(url.host);
  if (!own && url.host !== 'www.deutsche-boerse.com') return null;
  const raw = url.pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  const path = own && /^[a-z0-9/-]+$/.test(raw) ? raw
    : showcasePath(`https://www.deutsche-boerse.com${raw}`)?.path;
  return path && announcementKind(path) ? path : null;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const textOf = (h) => decode(String(h).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim();

/** the inner HTML of the first <div> whose class list has `cls` (balanced on div), or null */
function divWithClass(html, cls) {
  const m = new RegExp(`<div[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`).exec(html);
  if (!m) return null;
  const start = m.index + m[0].length;
  const tag = /<\/?div\b[^>]*>/g;
  tag.lastIndex = start;
  let depth = 1;
  let t = tag.exec(html);
  while (t) {
    depth += t[0][1] === '/' ? -1 : 1;
    if (!depth) return html.slice(start, t.index);
    t = tag.exec(html);
  }
  return null;
}

/** www's detail page: { title, topline, highlight, detail (HTML) }, or null when it is none */
export function parseAnnouncement(html) {
  const page = String(html || '');
  const h1 = /<h1[^>]*class="[^"]*dbg-page-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/.exec(page);
  const detail = divWithClass(page, 'detailText');
  if (!h1 || detail === null) return null;
  return {
    title: textOf(h1[1]),
    topline: textOf(divWithClass(page, 'topline') || ''),
    highlight: textOf(divWithClass(page, 'text-highlight') || ''),
    detail: detail.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, ''),
  };
}

/** abbreviations of www's disclosure texts that end in a full stop but not a sentence */
const ABBREVIATIONS = new Set(['abs', 'abschn', 'art', 'bzw', 'ca', 'co', 'corp', 'dr', 'gem', 'ggf', 'inc', 'lit', 'ltd', 'mio', 'mrd', 'nr', 'no', 'prof', 'sec', 'sog', 'st', 'vgl', 'ziff']);

/**
 * the first sentence of a text, at most 200 characters: up to the first full stop, question or
 * exclamation mark that is followed by the end or a capital letter, is not an abbreviation's
 * ("EUR 600 Mio. und", "Art. 5 Abs. 1") and has at least three words before it ("Testdaten AG."
 * alone is a name); an issuer line the disclosure service repeats ("X AG X AG: …") is said once
 */
export function firstSentence(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().replace(/^(.{3,80}?)(?: \1)+(?=[:\s])/, '$1');
  const end = [...t.matchAll(/([\p{L}\p{N}]*)[.!?](?=$|\s+[\p{Lu}])/gu)]
    .filter((m) => !ABBREVIATIONS.has(m[1].toLowerCase()))
    .map((m) => m.index + m[0].length)
    .find((i) => t.slice(0, i).split(' ').length >= 3);
  const out = end ? t.slice(0, end) : t;
  if (out.length <= 200) return out;
  return `${out.slice(0, 199).replace(/\s+\S*$/, '')}…`;
}

const block = (name, rows) => `<div class="${name}">${rows.map((cells) => `<div>${cells.map((c) => `<div>${c}</div>`).join('')}</div>`).join('')}</div>`;

/**
 * www's HTML without its layout tables (class noDataTable: www wraps a whole EQS text in one, and
 * puts empty ones after it): their own table, tbody, tr and td tags go, their content and the data
 * tables in them stay. Runs before sanitizing, which drops the classes. { html, nested }: per data
 * table in document order, whether it stood inside a layout table (www's voting rights notices:
 * 728 px wide, it keeps that width on phones and scrolls sideways).
 */
function unwrapLayoutTables(html) {
  const tables = [];
  const nested = [];
  const out = html.replace(/<(\/?)(table|thead|tbody|tfoot|tr|td|th)\b[^>]*>/gi, (tag, close, name) => {
    const isTable = name.toLowerCase() === 'table';
    if (isTable && !close) {
      const layout = /\bnoDataTable\b/.test(tag);
      if (!layout) nested.push(tables.includes(true));
      tables.push(layout);
    }
    const layout = tables.at(-1) === true;
    if (isTable && close) tables.pop();
    return layout ? '' : tag;
  });
  return { html: out, nested };
}

/**
 * sanitized HTML with each <table> as a table block (rows and cells as divs), innermost first: a
 * table from www's layout table is spaced wide auto (as the hand-imported voting rights notice),
 * one on its own fits the column on phones (spaced)
 */
function withTableBlocks(html, nested = []) {
  const innermost = /<table\b[^>]*>((?:(?!<table\b)[\s\S])*?)<\/table>/gi;
  let out = html;
  const count = { at: 0 };
  for (let round = 0; round < 10 && /<table\b/i.test(out); round += 1) {
    out = out.replace(innermost, (_, inner) => {
      const rows = [...inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
        .map(([, tr]) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, c]) => c.trim()))
        .filter((cells) => cells.length);
      // a data table inside another (none seen on www) counts as nested
      const wide = round > 0 || nested[count.at] !== false;
      count.at += 1;
      if (!rows.length) return '';
      return block(wide ? 'table spaced wide auto' : 'table spaced', rows);
    });
  }
  return out;
}

const same = (a, b) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * the description: the first sentence of the text's first line that says something. www's EQS
 * texts are lines without full stops (the issuer, the heading, the date): a line of fewer than
 * four words ("Deutsche Börse AG") or equal to the title is skipped. Else the summary, else the
 * title.
 */
function describe(detail, highlight, title) {
  const line = plainText(detail).split('\n')
    .find((l) => l.split(' ').length >= 4 && !same(l, title));
  return firstSentence(line || highlight || title);
}

const dateLine = (date, lang) => new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-GB', {
  timeZone: 'Europe/Berlin', day: lang === 'de' ? '2-digit' : 'numeric', month: lang === 'de' ? '2-digit' : 'short', year: 'numeric',
}).format(date);

/** the site's default share image (order 190): a copy sets it, so the teaser's picture is not it */
const SHARE_IMAGE = '/default-meta-image.png';
const SHARE_ROW = `<div><div>Image</div><div>${SHARE_IMAGE}</div></div>`;

/** a stored copy with the default share image as its metadata's first row (once) */
export function withShareImage(html) {
  const doc = String(html || '');
  if (doc.includes('<div>Image</div>') || !doc.includes('<div class="metadata">')) return doc;
  return doc.replace('<div class="metadata">', `<div class="metadata">${SHARE_ROW}`);
}

/** month names by their first three letters, English and German ("Mär", "Mai", "Okt", "Dez") */
const MONTHS = Object.fromEntries([
  ['jan', 1], ['feb', 2], ['mar', 3], ['mär', 3], ['apr', 4], ['may', 5], ['mai', 5], ['jun', 6],
  ['jul', 7], ['aug', 8], ['sep', 9], ['oct', 10], ['okt', 10], ['nov', 11], ['dec', 12], ['dez', 12],
]);

/**
 * www's date line as an ISO date (order 190): "Erschienen am: 17.09.2026", "Datum: 14. Nov.. 2023
 * 10:45", "Release date: Oct 15, 2026" or "15 October 2026"; null when it holds no valid date
 */
export function announcementDate(text) {
  const t = String(text || '');
  let y;
  let m;
  let d;
  const de = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(t);
  const en = /\b([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})/.exec(t);
  const en2 = /\b(\d{1,2})\.? ([A-Za-zÄÖÜäöü]{3,9})\.*,? (\d{4})/.exec(t);
  if (de) [, d, m, y] = de.map(Number);
  else if (en || en2) {
    const [mon, day, year] = en ? [en[1], en[2], en[3]] : [en2[2], en2[1], en2[3]];
    m = MONTHS[mon.slice(0, 3).toLowerCase()] || 0;
    [d, y] = [Number(day), Number(year)];
  }
  if (!y || !m || !d) return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const back = new Date(`${iso}T12:00:00Z`);
  return back.getUTCMonth() + 1 === m && back.getUTCDate() === d ? iso : null;
}

/** the date line of a stored copy (its topline block), or null */
export function toplineOf(html) {
  const m = /<div class="topline"><div><div>([\s\S]*?)<\/div><\/div><\/div>/.exec(String(html || ''));
  return m ? decode(m[1]).trim() : null;
}

/** the IR sign-up teaser's picture: the site's media (an overlay page has none of its own) */
const SIGNUP_PICTURE = 'https://main--dbg-com--moved-permanently.aem.live/media_1a5def5d227ff85b150bdc1444ef6e5f2fc036856.png';
const SIGNUP = {
  de: {
    title: 'Unser Anmeldeservice',
    points: ['Investor-Relations-Updates direkt in Ihr Postfach', 'Einfache und kostenlose Registrierung',
      'Monatliche Handelsstatistiken und wichtige Kennzahlen'],
    href: `${DE.hub[0]}/sign-up-service`,
    button: 'JETZT ANMELDEN',
  },
  en: {
    title: 'Our Sign-up Service',
    points: ['Receive Investor Relations updates delivered directly to your inbox', 'Quick and free registration',
      'Monthly trade statistics and key business figures'],
    href: `${EN.hub[0]}/sign-up-service`,
    button: 'SIGN ME UP',
  },
};

/**
 * the IR sign-up teaser (order 190): www shows it above the footer of every IR announcement detail,
 * the IR pages of the site end with it as a teaser block; this is the form most of them have
 */
export function signupTeaser(lang) {
  const s = SIGNUP[lang === 'en' ? 'en' : 'de'];
  return block('teaser', [[
    `<picture><img src="${SIGNUP_PICTURE}" alt=""></picture>`,
    `<h2>${s.title}</h2><ul>${s.points.map((p) => `<li>${p}</li>`).join('')}</ul>`
      + `<p><strong><a href="${s.href}">${s.button}</a></strong></p>`,
  ]]);
}

/**
 * a stored copy written before order 190 with the sign-up teaser as its last section, as
 * announcementPage writes it now; a copy that has it, or a document without main, unchanged
 */
export function withSignupTeaser(html, lang) {
  const doc = String(html || '');
  if (doc.includes('<div class="teaser">') || !doc.includes('</main>')) return doc;
  return doc.replace('</main>', `<div>${signupTeaser(lang)}</div>\n</main>`);
}

/**
 * a stored copy as a Document Authoring document: the same main (sections, blocks, metadata) in
 * DA's body with an empty header and footer; null for a copy without main
 */
export function daDocument(html) {
  const main = /<main>[\s\S]*<\/main>/.exec(String(html || ''));
  return main ? `<body><header></header>${main[0]}<footer></footer></body>` : null;
}

/**
 * which copies a run refreshes (order 190): copied by a page version from `from` (its text is
 * current) up to before `to`, the sitemap items first, then the list items, each newest first by
 * www id; at most perRun, and the cap (the pilot) counts every copy ever refreshed.
 * { take, total, refreshed, left }
 */
export function refreshTodo(rows, {
  from, to, perRun = 50, cap = null,
} = {}) {
  const id = (p) => Number(String(p).split('-').pop()) || 0;
  const first = (r) => (r.origin === 'sitemap' ? 0 : 1);
  // the newest older version first (order 190: version 3 has the teaser's picture as its image)
  const waiting = rows.filter((r) => r.state === 'copied' && r.version >= from && r.version < to)
    .sort((a, b) => b.version - a.version || first(a) - first(b) || id(b.path) - id(a.path));
  const refreshed = rows.filter((r) => r.refreshed && r.version >= to).length;
  const room = Math.max(0, Math.min(perRun, cap === null ? Infinity : cap - refreshed));
  return {
    take: waiting.slice(0, room),
    total: waiting.length + refreshed,
    refreshed,
    left: waiting.length,
  };
}

/**
 * the generated page of a list item and its www detail: { path, title, description, html };
 * throws when the item is not an IR announcement or the page is no detail
 */
export function announcementPage({ item, html, now = new Date() }) {
  const at = showcasePath(item.url);
  const kind = at && announcementKind(at.path);
  if (!kind) throw new ApiError(400, 'refused', `${item.url} is not an IR announcement`);
  const parsed = parseAnnouncement(html);
  if (!parsed) throw new ApiError(502, 'source', `${item.url} shows no announcement (no title or text)`);
  const L = kind.lang === 'de' ? DE : EN;
  const unwrapped = unwrapLayoutTables(parsed.detail);
  const body = withTableBlocks(sanitizeHtml(unwrapped.html, item.url), unwrapped.nested);
  const title = parsed.title || item.title || '';
  const description = describe(parsed.detail, parsed.highlight, title);
  const breadcrumb = block('breadcrumb', [[`<ul><li><a href="${L.home}">Deutsche Börse Group</a></li>`
    + `<li><a href="${L.home}/investor-relations">${L.ir}</a></li>`
    + `<li><a href="${L.hub[0]}">${esc(L.hub[1])}</a></li>`
    + `<li><a href="${kind.list.path}">${esc(kind.list.title)}</a></li></ul>`]]);
  const source = kind.lang === 'de'
    ? `Quelle: <a href="${esc(item.url)}">www.deutsche-boerse.com</a> (Originalmeldung), automatisch übernommen am ${dateLine(now, 'de')}`
    : `Source: <a href="${esc(item.url)}">www.deutsche-boerse.com</a> (original announcement), copied automatically on ${dateLine(now, 'en')}`;
  const meta = block('metadata', [
    // order 190: the default share image, as www's notices have it (not the teaser's picture)
    ['Image', SHARE_IMAGE],
    ['Title', esc(title)],
    ['Template', 'announcement'],
    ['lang', kind.lang],
    ['Description', esc(description)],
    ['sidebar-contact', '/fragments/sidebar-contact-ir'],
  ]);
  const sections = [
    breadcrumb,
    [
      `<h1>${esc(title)}</h1>`,
      parsed.topline ? block('topline', [[esc(parsed.topline)]]) : '',
      parsed.highlight ? block('text-highlight', [[esc(parsed.highlight)]]) : '',
      body,
      `<p class="announcement-source">${source}</p>`,
      meta,
    ].join('\n'),
    signupTeaser(kind.lang),
  ];
  return {
    path: at.path,
    title,
    description,
    published: announcementDate(parsed.topline),
    html: `<!DOCTYPE html>
<html><head><title>${esc(title)}</title></head><body><header></header><main>
${sections.map((s) => `<div>${s}</div>`).join('\n')}
</main><footer></footer></body></html>`,
  };
}

/**
 * which items a run takes: { take: [{ ...item, path }], total, copied, exists, released, left };
 * `done` maps a path to its state ('copied', 'exists', 'released': handed back to editors). The
 * lists are taken in turn, each newest first, at most perRun in all; perList (the pilot) caps how
 * many of each list are ever copied.
 */
export function announcementTodo(items, done, { perRun = 25, perList = null } = {}) {
  const lists = new Map();
  let copied = 0;
  let exists = 0;
  let released = 0;
  const seen = new Set();
  items.forEach((item) => {
    const at = showcasePath(item.url);
    if (!at || !announcementKind(at.path) || seen.has(at.path)) return;
    seen.add(at.path);
    const state = done.get(at.path);
    if (state === 'copied') copied += 1;
    if (state === 'exists') exists += 1;
    if (state === 'released') released += 1;
    const key = `${item.source} ${item.lang}`;
    if (!lists.has(key)) lists.set(key, { open: [], used: 0 });
    const list = lists.get(key);
    if (state) list.used += 1;
    else list.open.push({ ...item, path: at.path });
  });
  lists.forEach((l) => {
    l.open.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    if (perList !== null) l.open.splice(Math.max(0, perList - l.used));
  });
  const take = [];
  const queues = [...lists.values()].map((l) => l.open);
  while (take.length < perRun && queues.some((q) => q.length)) {
    queues.forEach((q) => { if (q.length && take.length < perRun) take.push(q.shift()); });
  }
  return {
    take,
    total: seen.size,
    copied,
    exists,
    released,
    left: seen.size - copied - exists - released,
  };
}

/**
 * the lists of a run's reading (order 184): { short: [{ list, read, www, lastFull }], lastFull }.
 * A list is short when its read was cut (partial: the time budget or a failed page) or it has
 * fewer items than www states. `lastFull` maps "source lang" to the items of its last full read;
 * a short read never lowers it.
 */
export function listReads(files, lastFull = {}) {
  const next = { ...lastFull };
  const short = [];
  (files || []).forEach((f) => {
    const list = `${f.source} ${f.lang}`;
    const read = (f.records || []).length;
    const www = Number.isInteger(f.total) ? f.total : null;
    // order 190: more than www states is short too (pages of different moments)
    if (f.partial || (www !== null && read !== www)) {
      short.push({
        list,
        read,
        www,
        lastFull: Number.isInteger(lastFull[list]) ? lastFull[list] : null,
        ...(f.failed ? { failed: f.failed } : {}),
      });
    } else next[list] = read;
  });
  return { short, lastFull: next };
}

/**
 * the counts of a run with short lists (order 184): the items a short list did not show are
 * counted as at their last full read (its total, or what www states), and its known pages by
 * their state (`unseen`: the state rows of the short lists that this run did not see); left
 * follows. Nothing is ever treated as gone.
 */
export function shortReadCounts(counts, short, unseen = {}) {
  const gap = (s) => Math.max(0, (s.lastFull ?? s.www ?? s.read) - s.read);
  const missing = short.reduce((n, s) => n + gap(s), 0);
  // order 190: a short list adds at most what it is missing against its last full read (its
  // known copies include items www has removed since); per list when `unseen` is keyed by list
  const perList = short.some((s) => unseen[s.list] && typeof unseen[s.list] === 'object');
  const groups = perList ? short.map((s) => [gap(s), unseen[s.list] || {}]) : [[missing, unseen]];
  const add = { copied: 0, exists: 0, released: 0 };
  groups.forEach(([room, u]) => {
    let left = room;
    ['copied', 'exists', 'released'].forEach((k) => {
      const n = Math.min(left, u[k] || 0);
      add[k] += n;
      left -= n;
    });
  });
  const total = counts.total + missing;
  const copied = counts.copied + add.copied;
  const exists = counts.exists + add.exists;
  const released = (counts.released || 0) + add.released;
  return {
    total, copied, exists, released, left: total - copied - exists - released,
  };
}

/* ---------- order 190: the items only www's group sitemaps list ---------- */

const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
};
const xmlText = (s) => String(s).trim().replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => ENTITIES[e]);

/** a sitemap file: { sitemaps: [loc] (an index), urls: [{ loc, lastmod }] (a urlset) } */
export function parseSitemap(xml) {
  const text = String(xml || '');
  const sitemaps = [...text.matchAll(/<sitemap>([\s\S]*?)<\/sitemap>/g)]
    .map(([, s]) => (/<loc>([\s\S]*?)<\/loc>/.exec(s) || [])[1]).filter(Boolean).map(xmlText);
  const urls = [...text.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, u]) => {
    const loc = (/<loc>([\s\S]*?)<\/loc>/.exec(u) || [])[1];
    const lastmod = (/<lastmod>([\s\S]*?)<\/lastmod>/.exec(u) || [])[1];
    return loc ? { loc: xmlText(loc), lastmod: lastmod ? xmlText(lastmod) : null } : null;
  }).filter(Boolean);
  return { sitemaps, urls };
}

/**
 * the announcement details among a sitemap's addresses: [{ url, path, source, lang, id }], the
 * copy's path as for a list item, the www id its last number; once per path, in sitemap order
 */
export function sitemapAnnouncements(urls) {
  const seen = new Set();
  return (urls || []).flatMap(({ loc }) => {
    let u;
    try {
      u = new URL(loc);
    } catch (e) {
      return [];
    }
    const url = `https://www.deutsche-boerse.com${u.pathname}`;
    const at = showcasePath(url);
    const kind = at && announcementKind(at.path);
    if (!kind || seen.has(at.path)) return [];
    seen.add(at.path);
    const id = Number((/-(\d+)$/.exec(at.path) || [])[1]) || 0;
    return [{
      url, path: at.path, source: kind.source, lang: kind.lang, id,
    }];
  });
}

/**
 * which sitemap items a run takes: { take, total, copied, exists, released, gone, failed, left }.
 * Items a list shows are list items (`listPaths`), not sitemap items. `done` maps a path to its
 * state (copied, exists, released, gone, failed: failed too often). Newest first by www id, at most
 * perRun; `cap` (the pilot) limits how many sitemap items are ever taken.
 */
export function sitemapTodo(items, done, listPaths, { perRun = 25, cap = null } = {}) {
  const mine = (items || []).filter((i) => !listPaths.has(i.path));
  const count = (state) => mine.filter((i) => done.get(i.path) === state).length;
  const copied = count('copied');
  const exists = count('exists');
  const released = count('released');
  const gone = count('gone');
  const failed = count('failed');
  const used = copied + exists + released + gone + failed;
  const room = Math.max(0, Math.min(perRun, cap === null ? Infinity : cap - used));
  const take = mine.filter((i) => !done.has(i.path)).sort((a, b) => b.id - a.id).slice(0, room);
  return {
    take,
    total: mine.length,
    copied,
    exists,
    released,
    gone,
    failed,
    left: mine.length - used,
  };
}

/** www's answer that means an address is gone: 404, 410 or a redirect */
export const goneStatus = (status) => status === 404 || status === 410
  || (status >= 300 && status < 400);
