/**
 * The data mapping of the headless example (order 107): plain functions from the showcase's
 * public API answers to what the pages render. No React, no network. Tests: test/map.test.mjs.
 *
 * Page HTML (default content and block cells, from GraphQL page(path:) { content } since order 111,
 * or from /api/content/<path>) becomes plain nodes:
 * headings, paragraphs (text and links), lists and images. Nothing else is rendered: no raw
 * HTML, scripts or frames, so the example never needs dangerouslySetInnerHTML.
 */

/**
 * The API's types (order 121, examples/types): the answers this module reads, as JSDoc types,
 * so an editor and `tsc --checkJs` know their fields; they change with the API description and
 * the schema (npm run types).
 * @typedef {import('../../types/api.d.ts').components['schemas']['Content']} ContentJson
 * @typedef {import('../../types/graphql.d.ts').Query} GraphqlQuery
 * @typedef {{ data?: Partial<GraphqlQuery> | null, errors?: { message: string }[] }} GraphqlAnswer
 */

/** blocks the example renders from their cells (headings, text, images); all others are a named box */
export const KNOWN_BLOCKS = ['teaser', 'cards', 'columns', 'lightbox-image'];

/**
 * card-like blocks: from GraphQL their structured entries (order 116), so the example needs no
 * knowledge of their cell layout (title, text, image, link per card)
 */
export const CARD_BLOCKS = ['cards', 'teaser', 'teaser-grid', 'columns'];

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return ENTITIES[e.toLowerCase()] ?? all;
});
const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag);
  return m ? decode(m[1]) : null;
};
const safeHref = (href) => (href && /^https?:\/\//i.test(href) ? href : null);

/** text runs and links of an inline HTML fragment: [{ text }, { text, href }] */
function inline(html) {
  const parts = [];
  const push = (text, href = null) => {
    const t = text.replace(/\s+/g, ' ');
    if (!t) return;
    const last = parts[parts.length - 1];
    if (last && !last.href && !href) last.text += t;
    else parts.push(href ? { text: t, href } : { text: t });
  };
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>|<br\s*\/?>|<[^>]+>|([^<]+)/gi;
  for (const [, aAttrs, aText, text] of String(html).matchAll(re)) {
    if (aAttrs !== undefined) {
      const label = decode(aText.replace(/<[^>]+>/g, ''));
      const href = safeHref(attr(`<a ${aAttrs}>`, 'href'));
      push(label, href);
    } else if (text !== undefined) push(decode(text));
  }
  if (parts.length) {
    parts[0].text = parts[0].text.replace(/^\s+/, '');
    parts[parts.length - 1].text = parts[parts.length - 1].text.replace(/\s+$/, '');
  }
  return parts.filter((p) => p.text);
}

/** a page HTML fragment as nodes: heading, paragraph, list, image */
export function htmlToNodes(html) {
  const nodes = [];
  const src = String(html || '').replace(/<(script|style|iframe|template|noscript)\b[\s\S]*?<\/\1>/gi, '');
  const re = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>|<(ul|ol)\b[^>]*>([\s\S]*?)<\/\3>|<picture\b[^>]*>([\s\S]*?)<\/picture>|(<img\b[^>]*>)|<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  for (const [, level, heading, listTag, list, picture, img, para] of src.matchAll(re)) {
    if (level) {
      const text = decode(heading.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      if (text) nodes.push({ type: 'heading', level: Number(level), text });
    } else if (listTag) {
      const items = [...list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(([, li]) => inline(li)).filter((i) => i.length);
      if (items.length) nodes.push({ type: 'list', ordered: listTag.toLowerCase() === 'ol', items });
    } else if (picture !== undefined || img) {
      const tag = img || /<img\b[^>]*>/i.exec(picture)?.[0];
      const url = tag ? safeHref(attr(tag, 'src')) : null;
      if (url) {
        const node = { type: 'image', src: url, alt: attr(tag, 'alt') || '' };
        const width = Number(attr(tag, 'width'));
        const height = Number(attr(tag, 'height'));
        if (width && height) Object.assign(node, { width, height });
        nodes.push(node);
      }
    } else if (para !== undefined) {
      // a paragraph that only wraps a picture is the image
      const pic = /<picture\b[\s\S]*?<\/picture>|<img\b[^>]*>/i.exec(para);
      if (pic && !para.replace(pic[0], '').replace(/<[^>]+>/g, '').trim()) nodes.push(...htmlToNodes(pic[0]));
      else {
        const parts = inline(para);
        if (parts.length) nodes.push({ type: 'paragraph', parts });
      }
    }
  }
  return nodes;
}

const langFrom = (path) => /^\/[a-z]+-(de|en)(\/|$)/.exec(path || '')?.[1] ?? null;

/**
 * a page of /api/content/<path>: { path, url, title, description, lang, sections }
 * @param {ContentJson & { error?: string, message?: string }} json
 */
export function contentView(json) {
  if (!json || json.error) throw new Error(json?.message || 'no page');
  return {
    path: json.path,
    url: json.url,
    title: json.metadata?.title || json.path,
    description: json.metadata?.description || '',
    // the page JSON has lang only when the page sets it; the showcase's pages say it by folder
    lang: json.lang || langFrom(json.path),
    sections: (json.sections || []).map((section) => ({
      items: (section.content || []).map((item) => {
        if (item.type !== 'block') return { type: 'content', nodes: htmlToNodes(item.html) };
        if (!KNOWN_BLOCKS.includes(item.name)) {
          return {
            type: 'block', name: item.name, variants: item.variants || [], known: false,
          };
        }
        return {
          type: 'block', name: item.name, variants: item.variants || [], known: true, cells: (item.rows || []).map((row) => row.flatMap((cell) => htmlToNodes(cell))),
        };
      }),
    })),
  };
}

const failOn = (body) => {
  if (!body?.data && body?.errors?.length) throw new Error(body.errors.map((e) => e.message).join('; '));
  if (body?.error) throw new Error(body.message || body.error);
};

/**
 * the GraphQL query of a page with its content (order 111): one API for the whole example. The
 * HTML is sanitized by the API already; htmlToNodes reads it all the same. Cost 11, depth 5.
 */
export const PAGE_QUERY = 'query ($path: String!) { page(path: $path) { path url title content { title description lang items { section kind name variants html cells { row column html } form entries { title text image { src alt width height } link { href label } } } } } }';

const safeImage = (image) => {
  const src = safeHref(image?.src);
  if (!src) return null;
  const out = { src, alt: image.alt || '' };
  if (image.width && image.height) Object.assign(out, { width: image.width, height: image.height });
  return out;
};

/** a structured entry as the example renders it: { title, text (lines), image, link } */
const entryView = (e) => {
  const href = safeHref(e.link?.href);
  return {
    title: e.title || null,
    text: String(e.text || '').split('\n').filter(Boolean),
    image: safeImage(e.image),
    link: href ? { href, label: e.link.label || e.title || href } : null,
  };
};

/**
 * a page from GraphQL page(path:) { content }: the same view as contentView
 * @param {GraphqlAnswer} body
 */
export function pageView(body) {
  failOn(body);
  const page = body.data?.page;
  if (!page?.content) throw new Error(`no page${page ? ' content' : ''}`);
  const c = page.content;
  const sections = [];
  (c.items || []).forEach((item) => {
    sections[item.section] ||= { items: [] };
    const { items } = sections[item.section];
    if (item.kind !== 'block') {
      items.push({ type: 'content', nodes: htmlToNodes(item.html) });
      return;
    }
    const cards = CARD_BLOCKS.includes(item.name) && item.form === 'items';
    const known = cards || KNOWN_BLOCKS.includes(item.name);
    const block = {
      type: 'block', name: item.name, variants: item.variants || [], known,
    };
    if (cards) block.entries = (item.entries || []).map(entryView);
    else if (known) {
      // one node list per row, as contentView
      const rows = [];
      (item.cells || []).forEach((cell) => { (rows[cell.row] ||= []).push(...htmlToNodes(cell.html)); });
      block.cells = Array.from(rows, (row) => row || []);
    }
    items.push(block);
  });
  return {
    path: page.path,
    url: page.url,
    title: c.title || page.title || page.path,
    description: c.description || '',
    lang: c.lang || langFrom(page.path),
    sections: sections.filter(Boolean),
  };
}

/** the GraphQL query of the press list (newest 20) */
export const pressQuery = (lang) => `{ news(source: DBG_PRESS, lang: ${lang === 'de' ? 'DE' : 'EN'}, limit: 20) { total more items { date title url showcaseUrl } meta { source asOf stale } } }`;

/**
 * the press list: { items: [{ date, title, url, showcase }], source, asOf, stale, total, more };
 * url is the showcase's own copy where the API names one (showcase: true, order 111), else www
 */
/** @param {GraphqlAnswer} body */
export function pressList(body) {
  failOn(body);
  const news = body.data?.news;
  return {
    items: (news?.items || []).map((i) => {
      const own = safeHref(i.showcaseUrl);
      return {
        date: i.date, title: i.title, url: own || safeHref(i.url), showcase: Boolean(own),
      };
    }),
    source: news?.meta?.source || '',
    asOf: news?.meta?.asOf || null,
    stale: Boolean(news?.meta?.stale),
    // what the source has, and whether the list is cut off (the API says so since order 108)
    total: news?.total ?? null,
    more: Boolean(news?.more),
  };
}

export const INSTRUMENT_QUERY = 'query ($isin: String) { instrument(isin: $isin) { isin wkn symbol name type issuer underlying currency venue maturity strike segment testData } }';

const FACTS = [['ISIN', 'isin'], ['WKN', 'wkn'], ['Symbol', 'symbol'], ['Type', 'type'], ['Issuer', 'issuer'], ['Underlying', 'underlying'], ['Currency', 'currency'], ['Venue', 'venue'], ['Maturity', 'maturity'], ['Strike', 'strike'], ['Segment', 'segment']];

/**
 * one instrument: { isin, name, testData, facts: [[label, value]] } or null
 * @param {GraphqlAnswer} body
 */
export function instrumentView(body) {
  failOn(body);
  const i = body.data?.instrument;
  if (!i) return null;
  return {
    isin: i.isin,
    name: i.name,
    testData: Boolean(i.testData),
    facts: FACTS.filter(([, key]) => i[key] !== null && i[key] !== undefined && i[key] !== '').map(([label, key]) => [label, String(i[key])]),
  };
}

/** the public API the browser asks (the search page, order 128) */
export const PUBLIC_API = 'https://deutsche-boerse.goeslive.today';
const BRAND_NAMES = { dbg: 'Deutsche Börse Group', eurex: 'Eurex' };

/**
 * the /api/search address for what the visitor typed, or null when there is nothing to ask
 * (fewer than 2 letters or digits: the API would answer 400)
 */
export function searchUrl({
  q = '', lang = 'en', brand = '', offset = 0, limit = 20,
} = {}) {
  const query = String(q).trim().replace(/\s+/g, ' ');
  if ((query.match(/[\p{L}\p{N}]/gu) || []).length < 2 || query.length > 100) return null;
  const p = new URLSearchParams({ q: query, lang: lang === 'de' ? 'de' : 'en', limit: String(limit) });
  if (brand === 'dbg' || brand === 'eurex') p.set('brand', brand);
  if (offset) p.set('offset', String(offset));
  return `${PUBLIC_API}/api/search?${p}`;
}

/** an /api/search answer as rows: { total, asOf, pages, items: [{ key, href, title, description, brand, type, date, other }] } */
export function searchView(body) {
  if (!body || body.error) throw new Error(body?.message || 'no answer');
  return {
    total: body.total ?? 0,
    asOf: body.index?.asOf ?? null,
    pages: body.index?.pages ?? 0,
    items: (body.items || []).map((i) => ({
      key: i.path,
      href: safeHref(i.url),
      title: i.title || i.path,
      description: i.description || '',
      brand: BRAND_NAMES[i.brand] || i.brand,
      type: i.type,
      date: i.date ? i.date.slice(0, 10) : null,
      other: Boolean(i.other),
    })),
  };
}
