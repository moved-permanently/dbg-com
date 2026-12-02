/**
 * The pure parts of the digest (order 136): sections from the API's answers, the CSV, the static
 * HTML page and the command line. No I/O; typed through JSDoc against the API's types
 * (examples/types/api.d.ts, generated from the Worker's OpenAPI description).
 *
 * @typedef {import('../../types/api.d.ts').components['schemas']['NewsList']} NewsList
 * @typedef {import('../../types/api.d.ts').components['schemas']['NewsItem']} NewsItem
 * @typedef {import('../../types/api.d.ts').components['schemas']['InstrumentSearch']} InstrumentSearch
 * @typedef {import('../../types/api.d.ts').components['schemas']['Instrument']} Instrument
 * @typedef {'de' | 'en'} Lang
 * @typedef {{ date: string, title: string, detail: string, href: string | null, showcase: boolean }} Row
 * @typedef {{ id: string, title: string, total: number | null, estimated: boolean, more: boolean, source: string, asOf: string | null, rows: Row[] }} Section
 * @typedef {{ path: string, status: number, fromCache: boolean, attempts: number }} RequestLine
 * @typedef {{ generatedAt: Date, lang: Lang, base: string, sections: Section[], requests: RequestLine[] }} Digest
 */

/** the IR lists of /api/news, with their names as the showcase shows them */
export const IR_SOURCES = {
  'dbg-ad-hoc': { en: 'Ad-hoc announcements', de: 'Ad-hoc-Mitteilungen' },
  'dbg-voting-rights': { en: 'Notifications of major holdings', de: 'Stimmrechtsmitteilungen' },
  'dbg-regulatory': { en: 'Regulatory announcements', de: 'Regulatorische Mitteilungen' },
};

const TEXT = {
  en: {
    heading: 'Deutsche Börse Group: digest',
    press: 'Press releases',
    instruments: 'Instrument search',
    productSearch: 'product-search',
    of: (n, total, estimated) => `${n} of ${estimated ? 'about ' : ''}${total}`,
    newest: 'newest first',
    more: 'more on the source',
    showcase: 'on the showcase',
    www: 'on www',
    made: 'Made',
    from: 'from the public API of',
    requests: 'Requests of this run',
    cached: '304 (from the cache)',
    none: 'No entries.',
    test: 'test data',
    locale: 'en-GB',
  },
  de: {
    heading: 'Deutsche Börse Group: Überblick',
    press: 'Pressemitteilungen',
    instruments: 'Produktsuche',
    productSearch: 'produktsuche',
    of: (n, total, estimated) => `${n} von ${estimated ? 'etwa ' : ''}${total}`,
    newest: 'neueste zuerst',
    more: 'mehr in der Quelle',
    showcase: 'im Showcase',
    www: 'auf www',
    made: 'Erstellt',
    from: 'aus der öffentlichen API von',
    requests: 'Anfragen dieses Laufs',
    cached: '304 (aus dem Cache)',
    none: 'Keine Einträge.',
    test: 'Testdaten',
    locale: 'de-DE',
  },
};

/** @param {unknown} value an absolute http(s) URL, else null */
export function safeHref(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** @param {unknown} value */
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c] || c));

/**
 * one CSV cell (RFC 4180): quoted when it holds a comma, a quote or a line break; a leading
 * = + - @ gets a ' so a spreadsheet shows it as text, never as a formula
 * @param {unknown} value
 */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = value === true ? 'yes' : value === false ? 'no' : String(value); // eslint-disable-line no-nested-ternary
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** @param {NewsItem} item */
function newsRow(item) {
  const own = safeHref(item.showcaseUrl);
  return {
    date: item.date || '', title: item.title, detail: item.topic || '', href: own || safeHref(item.url), showcase: Boolean(own),
  };
}

/**
 * the latest group press releases
 * @param {NewsList} list
 * @param {Lang} lang
 * @returns {Section}
 */
export function pressSection(list, lang) {
  return {
    id: 'press',
    title: TEXT[lang].press,
    total: list.total ?? null,
    estimated: false,
    more: Boolean(list.more),
    source: list.meta?.source || '',
    asOf: list.meta?.asOf ?? null,
    rows: (list.items || []).map(newsRow),
  };
}

/**
 * one IR list with its total
 * @param {NewsList} list
 * @param {keyof typeof IR_SOURCES} source
 * @param {Lang} lang
 * @returns {Section}
 */
export function irSection(list, source, lang) {
  return { ...pressSection(list, lang), id: source, title: IR_SOURCES[source][lang] };
}

/**
 * one instrument search; each instrument links to the showcase's product search for its ISIN
 * @param {InstrumentSearch} search
 * @param {string} query
 * @param {Lang} lang
 * @param {string} base
 * @returns {Section}
 */
export function instrumentSection(search, query, lang, base) {
  const t = TEXT[lang];
  return {
    id: 'instruments',
    title: `${t.instruments}: ${query}`,
    total: search.total ?? null,
    estimated: Boolean(search.estimated),
    more: (search.items || []).length < (search.total ?? 0),
    source: search.meta?.source || '',
    asOf: search.meta?.asOf ?? null,
    rows: (search.items || []).map((i) => ({
      date: '',
      title: `${i.name} (${i.isin})`,
      detail: [i.type, i.venue, i.currency, i.testData ? t.test : null].filter(Boolean).join(' · '),
      href: safeHref(`${base}/dbg-${lang}/${t.productSearch}?q=${encodeURIComponent(i.isin)}`),
      showcase: true,
    })),
  };
}

/**
 * @param {Digest} digest
 * @returns {Digest}
 */
export const buildDigest = (digest) => ({ ...digest, sections: digest.sections.map((s) => ({ ...s, rows: [...s.rows] })) });

/**
 * one header, one line per entry, CRLF line ends
 * @param {Digest} digest
 */
export function toCsv(digest) {
  /** @type {unknown[][]} */
  const lines = [['section', 'date', 'title', 'detail', 'url', 'on_showcase']];
  digest.sections.forEach((s) => s.rows.forEach((r) => lines.push([s.title, r.date, r.title, r.detail, safeHref(r.href) || '', r.showcase])));
  return `${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

const TIME = (/** @type {Lang} */ lang) => new Intl.DateTimeFormat(TEXT[lang].locale, {
  timeZone: 'Europe/Berlin', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZoneName: 'short',
});

const STYLE = `body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1a1a1a;background:#fff}
main{max-width:880px;margin:0 auto;padding:24px 20px 64px}h1{line-height:1.2}h2{margin-top:2em;border-top:1px solid #ddd;padding-top:.4em}
a{color:#009}a:focus-visible{outline:2px solid #09f;outline-offset:2px}.note{color:#555;margin:.2em 0 1em}
ol{padding-left:1.4em}li{margin:.5em 0}.meta{display:block;color:#555;font-size:14px}
table{border-collapse:collapse;font-size:14px}th,td{border:1px solid #ccc;padding:4px 8px;text-align:left}`;

/**
 * a self-contained static page: no scripts, nothing loaded from elsewhere (a CSP says so),
 * every text escaped, links only to http(s) URLs
 * @param {Digest} digest
 */
export function toHtml(digest) {
  const t = TEXT[digest.lang];
  const num = (/** @type {number} */ n) => n.toLocaleString(t.locale);
  const sections = digest.sections.map((s) => {
    const note = [
      s.total === null ? `${s.rows.length}` : t.of(s.rows.length, num(s.total), s.estimated),
      s.id === 'instruments' ? null : t.newest,
      s.more ? t.more : null,
    ].filter(Boolean).join(', ');
    const items = s.rows.map((r) => {
      // checked again here: whatever a section holds, only http(s) links reach the page
      const href = safeHref(r.href);
      const title = href ? `<a href="${escapeHtml(href)}">${escapeHtml(r.title)}</a>` : escapeHtml(r.title);
      const meta = [r.date, r.detail, href ? (r.showcase ? t.showcase : t.www) : null].filter(Boolean).map(escapeHtml).join(' · ');
      return `<li>${title}${meta ? `<span class="meta">${meta}</span>` : ''}</li>`;
    }).join('\n');
    return `<section>
<h2>${escapeHtml(s.title)}</h2>
<p class="note">${escapeHtml(note)}</p>
${items ? `<ol>\n${items}\n</ol>` : `<p>${t.none}</p>`}
</section>`;
  }).join('\n');
  const requests = digest.requests.map((r) => `<tr><td>${r.fromCache ? t.cached : escapeHtml(r.status)}</td><td><code>GET ${escapeHtml(r.path)}</code></td></tr>`).join('\n');
  return `<!doctype html>
<html lang="${digest.lang === 'de' ? 'de' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(t.heading)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${escapeHtml(t.heading)}</h1>
<p class="note">${t.made} ${escapeHtml(TIME(digest.lang).format(digest.generatedAt))} ${t.from} ${escapeHtml(digest.base)} (examples/node-digest).</p>
${sections}
<h2>${t.requests}</h2>
<table>
${requests}
</table>
</main>
</body>
</html>
`;
}

const OPTIONS = ['lang', 'ir', 'q', 'limit', 'out', 'cache', 'base'];

/**
 * the command line: --lang de|en, --ir <list>, --q <query>, --limit 1-20, --out <dir>,
 * --cache <file> or --no-cache, --base <API host>, --help
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const o = {
    lang: 'en', ir: 'dbg-voting-rights', q: 'SAP', limit: 5, out: 'out', cache: /** @type {string | null} */ ('.digest-cache.json'), base: 'https://deutsche-boerse.goeslive.today', help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--no-cache') o.cache = null;
    else if (a.startsWith('--') && OPTIONS.includes(a.slice(2))) {
      const value = argv[i + 1] ?? '';
      i += 1;
      const name = a.slice(2);
      if (name === 'limit') o.limit = Number(value);
      else /** @type {Record<string, unknown>} */ (o)[name] = value;
    } else throw new Error(`unknown option ${a}`);
  }
  if (!['de', 'en'].includes(o.lang)) throw new Error('--lang must be de or en');
  if (!Object.hasOwn(IR_SOURCES, o.ir)) throw new Error(`--ir must be ${Object.keys(IR_SOURCES).slice(0, -1).join(', ')} or ${Object.keys(IR_SOURCES).at(-1)}`);
  if (!Number.isInteger(o.limit) || o.limit < 1 || o.limit > 20) throw new Error('--limit must be 1 to 20');
  if (!o.q.trim() || o.q.length > 80) throw new Error('--q must be 1 to 80 characters');
  if (!/^https:\/\/[^/\s]+$|^http:\/\/127\.0\.0\.1(:\d+)?$/.test(o.base)) throw new Error('--base must be https:// or http://127.0.0.1 (https://<host>, or a local server http://127.0.0.1:<port>)');
  return o;
}
