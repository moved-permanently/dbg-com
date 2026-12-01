/**
 * Pure part of the content-api block: the /api/content path of a page, the page picker from
 * /api/search-index.json, the view model the independent renderer draws, the JSON folded per
 * section, safe URLs, the code sample and the timing line. No DOM, so it runs under node --test.
 */

const LABELS = {
  de: {
    pick: 'Seite auswählen',
    pages: 'Seiten',
    news: 'News',
    press: 'Pressemitteilungen',
    page: 'Seite',
    section: 'Abschnitt',
    text: '1 Text',
    texts: '{n} Texte',
    empty: 'leer',
    answer: 'Antwort in {ms} ms',
    server: 'davon {ms} ms auf dem Server',
    json: 'Die Antwort als JSON',
    rendered: 'Dieselbe Seite, nur aus dem JSON gerendert',
    renderedNote: 'Ein kleiner eigener Renderer in diesem Block: Überschriften, Text, Bilder und Links; jeder Block als neutrale Box mit Name und Zellen. Er nutzt weder den Code noch die Styles der Website.',
    openAll: 'Alle aufklappen',
    closeAll: 'Alle zuklappen',
    code: 'So liest ein anderes Frontend die Seite',
    copy: 'Code kopieren',
    copied: 'Kopiert',
    loading: 'Seite wird geladen …',
    error: 'Die Seite konnte nicht als JSON geladen werden.',
    noIndex: 'Die Seitenliste ist gerade nicht verfügbar.',
    open: 'Seite öffnen',
    rows: '{rows} × {cols}',
    blockBox: 'Block {name}',
  },
  en: {
    pick: 'Choose a page',
    pages: 'Pages',
    news: 'News',
    press: 'Press releases',
    page: 'Page',
    section: 'Section',
    text: '1 text',
    texts: '{n} texts',
    empty: 'empty',
    answer: 'Answer in {ms} ms',
    server: '{ms} ms of it on the server',
    json: 'The answer as JSON',
    rendered: 'The same page, rendered from the JSON alone',
    renderedNote: 'A small renderer of its own in this block: headings, text, images and links; every block as a neutral box with its name and cells. It uses neither the site’s code nor its styles.',
    openAll: 'Expand all',
    closeAll: 'Collapse all',
    code: 'How another frontend reads the page',
    copy: 'Copy code',
    copied: 'Copied',
    loading: 'Loading the page …',
    error: 'The page could not be loaded as JSON.',
    noIndex: 'The list of pages is not available right now.',
    open: 'Open page',
    rows: '{rows} × {cols}',
    blockBox: 'Block {name}',
  },
};

const isGerman = (lang) => String(lang || '').toLowerCase().startsWith('de');

/** A label in the document language with {placeholders} filled. */
export function label(key, lang, vars = {}) {
  const text = LABELS[isGerman(lang) ? 'de' : 'en'][key];
  if (text === undefined) return key;
  return text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all));
}

/** '/api/content/dbg-de/x' for a page path or URL; null for empty or '..' paths. */
export function contentApiPath(value) {
  if (!value || typeof value !== 'string') return null;
  let path = value.trim();
  try {
    if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
  } catch {
    return null;
  }
  path = path.split(/[?#]/)[0].replace(/\.(plain\.)?html$/, '');
  const segments = path.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  if (!segments.length || segments.some((s) => s === '..' || s === '.')) return null;
  return `/api/content/${segments.map(encodeURIComponent).join('/')}`;
}

const TYPES = [
  { type: 'page', key: 'pages', order: 'path' },
  { type: 'news', key: 'news', order: 'newest' },
  { type: 'press release', key: 'press', order: 'newest' },
];

/** Option groups for the picker: pages by path, news and press releases newest first. */
export function pageOptions(items, brand, lang) {
  const seen = new Set();
  const list = (Array.isArray(items) ? items : []).filter((item) => {
    if (!item || typeof item.path !== 'string' || seen.has(item.path)) return false;
    if (brand && item.brand && item.brand !== brand) return false;
    if (brand && !item.brand) return false;
    // English pages offer the English pages (an evaluator who switched to English stays there);
    // German pages keep every page of the brand
    if (!isGerman(lang) && item.lang && !String(item.lang).toLowerCase().startsWith('en')) return false;
    seen.add(item.path);
    return true;
  });
  return TYPES.map(({ type, key, order }) => {
    const ofType = list.filter((item) => (item.type || 'page') === type);
    ofType.sort(order === 'path'
      ? (a, b) => a.path.localeCompare(b.path)
      : (a, b) => (b.lastModified || 0) - (a.lastModified || 0) || a.path.localeCompare(b.path));
    return {
      label: label(key, lang),
      options: ofType.map((item) => ({ value: item.path, label: item.title || item.path })),
    };
  }).filter((group) => group.options.length);
}

const str = (v) => (typeof v === 'string' ? v : '');

/** The page as sections of { kind: 'html', html } and { kind: 'block', name, label, … } items. */
export function toViewModel(answer) {
  const a = answer && typeof answer === 'object' ? answer : {};
  const meta = a.metadata && typeof a.metadata === 'object' ? a.metadata : {};
  const sections = (Array.isArray(a.sections) ? a.sections : []).map((section, i) => {
    const content = Array.isArray(section?.content) ? section.content : [];
    const items = content.map((item) => {
      if (item?.type === 'block' && item.name) {
        const variants = Array.isArray(item.variants) ? item.variants.map(String) : [];
        const rows = (Array.isArray(item.rows) ? item.rows : [])
          .map((row) => (Array.isArray(row) ? row.map(str) : []));
        return {
          kind: 'block',
          name: String(item.name),
          label: variants.length ? `${item.name} (${variants.join(', ')})` : String(item.name),
          variants,
          rows,
          columns: rows.reduce((most, row) => Math.max(most, row.length), 0),
        };
      }
      if (item?.type === 'default' && str(item.html).trim()) return { kind: 'html', html: item.html };
      return null;
    }).filter(Boolean);
    return { number: i + 1, items };
  });
  const all = sections.flatMap((s) => s.items);
  return {
    title: str(meta.title),
    description: str(meta.description),
    path: str(a.path),
    url: str(a.url),
    lang: str(a.lang),
    sections,
    stats: {
      sections: sections.length,
      blocks: all.filter((i) => i.kind === 'block').length,
      texts: all.filter((i) => i.kind === 'html').length,
    },
  };
}

/** The answer as foldable parts: the page head (open), then one part per section (closed). */
export function foldSections(answer, lang) {
  const a = answer && typeof answer === 'object' ? answer : {};
  const head = {
    path: a.path, url: a.url, lang: a.lang, metadata: a.metadata, meta: a.meta,
  };
  const parts = [{
    label: `${label('page', lang)} ${a.path || '–'}`,
    json: JSON.stringify(head, null, 2),
    open: true,
  }];
  (Array.isArray(a.sections) ? a.sections : []).forEach((section, i) => {
    const content = Array.isArray(section?.content) ? section.content : [];
    const texts = content.filter((c) => c?.type === 'default').length;
    const blocks = content.filter((c) => c?.type === 'block').map((c) => c.name);
    const bits = [];
    if (texts) bits.push(texts === 1 ? label('text', lang) : label('texts', lang, { n: texts }));
    bits.push(...blocks.slice(0, 3));
    let summary = bits.join(', ') || label('empty', lang);
    if (blocks.length > 3) summary += ` +${blocks.length - 3}`;
    parts.push({
      label: `${label('section', lang)} ${i + 1} · ${summary}`,
      json: JSON.stringify(section, null, 2),
      open: false,
    });
  });
  return parts;
}

/** An absolute http(s), mailto or tel URL resolved against base; null for anything else. */
export function safeUrl(value, base) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw, base);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** A few lines of plain JavaScript that read the page from the API. */
export function codeSample(url) {
  const quoted = String(url).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return [
    `const res = await fetch('${quoted}');`,
    'const page = await res.json();',
    'for (const section of page.sections) {',
    '  for (const item of section.content) {',
    "    if (item.type === 'block') console.log(item.name, item.rows);",
    '    else console.log(item.html);',
    '  }',
    '}',
  ].join('\n');
}

/** "Antwort in 640 ms, davon 220 ms auf dem Server". */
export function timingLine(ms, tookMs, lang) {
  const nf = new Intl.NumberFormat(isGerman(lang) ? 'de-DE' : 'en-GB');
  const text = label('answer', lang, { ms: nf.format(Math.round(ms)) });
  if (tookMs === null || tookMs === undefined) return text;
  return `${text}, ${label('server', lang, { ms: nf.format(Math.round(tookMs)) })}`;
}
