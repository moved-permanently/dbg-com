/**
 * Page content for GraphQL (order 111): what /api/content/{path} answers (pageToJson in
 * content.js), in a shape a headless frontend can use without parsing HTML itself:
 *
 * - every HTML fragment (default content, each block cell) as sanitized HTML (an allow-list of
 *   text markup, links and images; absolute http(s) URLs only, no attributes beyond href, src,
 *   alt, width, height, colspan and rowspan) and as plain text;
 * - images as objects { src, alt, width, height }, src absolute on the brand host;
 * - flattened (sections, then items with their section's index, then cells with row and column),
 *   so page > content > items > cells > images > src stays within the depth limit of 6;
 * - since order 116 a block's structured form (block-data.js) on its item: form, entries,
 *   table, feed, video, panels, adopts (null or empty for default content and unmapped blocks).
 *
 * No DOM in the Worker: a small tokenizer, and anything it does not know is dropped (the tag, or
 * for script, style, iframe, svg and the like the element with its content). Pure functions;
 * tests: test/dbg-edge-page-content.test.mjs.
 */
import { decode } from './text.js';

/** what `content` adds to the cost of a page(path:) root field (it reads and converts a page) */
export const CONTENT_COST = 10;

const ALLOWED = {
  p: [],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  ul: [],
  ol: [],
  li: [],
  a: ['href'],
  strong: [],
  em: [],
  b: [],
  i: [],
  u: [],
  s: [],
  sub: [],
  sup: [],
  code: [],
  pre: [],
  blockquote: [],
  br: [],
  hr: [],
  img: ['src', 'alt', 'width', 'height'],
  table: [],
  thead: [],
  tbody: [],
  tr: [],
  th: ['colspan', 'rowspan'],
  td: ['colspan', 'rowspan'],
};
const VOID = new Set(['br', 'hr', 'img', 'source', 'input', 'meta', 'link', 'wbr', 'area', 'base', 'col',
  'embed', 'track', 'param']);
/** dropped with everything inside */
const DROP = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'template', 'noscript', 'svg',
  'math', 'object', 'embed', 'textarea', 'select', 'title', 'head']);
/** a line break in the plain text */
const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'div', 'section',
  'blockquote', 'pre', 'table', 'thead', 'tbody', 'tr', 'br', 'hr', 'picture', 'figure', 'figcaption']);

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|(<)/g;
const ATTR = /([a-zA-Z_:][\w:.-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

const escapeText = (s) => s.replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;'));
const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function attrsOf(raw) {
  const out = {};
  Array.from(String(raw || '').matchAll(ATTR)).forEach(([, name, dq, sq, bare]) => {
    out[name.toLowerCase()] = decode(dq ?? sq ?? bare ?? '');
  });
  return out;
}

/** an absolute http(s) URL, resolved against `base`, or null (javascript:, data:, mailto: …) */
function safeUrl(value, base) {
  if (!value) return null;
  try {
    const u = new URL(value.trim(), base || undefined);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

const selfClosing = (raw) => /\/\s*$/.test(raw || '');

/** the tokens of a fragment: { tag, close, attrs } or { text }; DROP elements already removed */
function tokens(html) {
  const out = [];
  let dropping = null;
  let depth = 0;
  Array.from(String(html || '').matchAll(TOKEN)).forEach(([all, close, name, raw, text, lt]) => {
    const tag = name?.toLowerCase();
    if (dropping) {
      if (tag === dropping && close) depth -= 1;
      else if (tag === dropping && !VOID.has(tag) && !selfClosing(raw)) depth += 1;
      if (depth <= 0) dropping = null;
    } else if (all.startsWith('<!--')) {
      // a comment: nothing
    } else if (tag && DROP.has(tag)) {
      if (!close && !selfClosing(raw)) {
        dropping = tag;
        depth = 1;
      }
    } else if (tag) {
      out.push({ tag, close: Boolean(close), attrs: raw });
    } else if (text !== undefined) {
      out.push({ text });
    } else if (lt) {
      out.push({ text: '&lt;' });
    }
  });
  return out;
}

/** a start tag with its allowed attributes, or null (a link or image without a safe URL) */
function startTag(t, base) {
  const attrs = attrsOf(t.attrs);
  let attrText = '';
  ALLOWED[t.tag].forEach((name) => {
    let value = attrs[name];
    if (value === undefined) return;
    if (name === 'href' || name === 'src') value = safeUrl(value, base);
    else if (['width', 'height', 'colspan', 'rowspan'].includes(name)) value = /^\d{1,5}$/.test(value.trim()) ? value.trim() : null;
    if (value === null) return;
    attrText += ` ${name}="${escapeAttr(value)}"`;
  });
  if (t.tag === 'a' && !attrText.includes(' href="')) return null;
  if (t.tag === 'img' && !attrText.includes(' src="')) return null;
  return `<${t.tag}${attrText}>`;
}

/**
 * sanitized HTML of a fragment: allowed tags with their allowed attributes, links and images
 * with absolute http(s) URLs (else the link's text alone, no image), everything else dropped;
 * text and entities kept as they are, open tags closed at the end, empty lines removed
 */
export function sanitizeHtml(html, base) {
  const out = [];
  const open = [];
  const closeAll = (from) => open.splice(from).reverse().forEach((o) => { if (o.kept) out.push(`</${o.tag}>`); });
  tokens(html).forEach((t) => {
    if (t.text !== undefined) {
      out.push(escapeText(t.text));
    } else if (t.close) {
      const at = open.map((o) => o.tag).lastIndexOf(t.tag);
      if (at >= 0) closeAll(at);
    } else if (ALLOWED[t.tag]) {
      const tag = startTag(t, base);
      if (tag) out.push(tag);
      if (!VOID.has(t.tag)) open.push({ tag: t.tag, kept: Boolean(tag) });
    } else if (!VOID.has(t.tag) && !selfClosing(t.attrs)) {
      // an element that is not allowed: its tag goes, its content stays
      open.push({ tag: t.tag, kept: false });
    }
  });
  closeAll(0);
  // the lines a dropped wrapper (picture, source, div) leaves empty go too
  return out.join('').replace(/\n[ \t]*(?=\n)/g, '').trim();
}

/** the plain text of a fragment: one line per block (paragraph, heading, list item, row) */
export function plainText(html) {
  const out = tokens(html).map((t) => {
    if (t.text !== undefined) return t.text === '&lt;' ? '<' : decode(t.text);
    if (BLOCK.has(t.tag)) return '\n';
    if ((t.tag === 'td' || t.tag === 'th') && !t.close) return '\t';
    return '';
  }).join('');
  return out.split('\n')
    .map((line) => line.replace(/[ \t\r\f\v\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

const dimension = (v) => (/^\d{1,5}$/.test(String(v ?? '').trim()) ? Number(v) : null);

/** the images of a fragment: [{ src, alt, width, height }], src absolute (http(s) only) */
export function imagesOf(html, base) {
  return tokens(html).filter((t) => t.tag === 'img' && !t.close).map((t) => {
    const a = attrsOf(t.attrs);
    return {
      src: safeUrl(a.src, base), alt: a.alt || '', width: dimension(a.width), height: dimension(a.height),
    };
  }).filter((image) => image.src);
}

/** a block's structured form as item fields (order 116); none: null and empty */
const structuredOf = (s) => ({
  form: s?.form ?? null,
  entries: s?.entries ?? [],
  table: s?.table ?? null,
  feed: s?.feed ?? null,
  video: s?.video ?? null,
  panels: s?.panels ?? null,
  adopts: s?.adopts ?? null,
});

const entries = (o) => Object.entries(o || {})
  .map(([name, value]) => ({ name, value: String(value ?? '') }));

/**
 * The content of a page for GraphQL from its /api/content JSON:
 * { title, description, lang, metadata: [{ name, value }], sections: [{ index, metadata }],
 *   items: [{ section, kind (default | block), name, variants, html, text, images, cells }] }.
 * Default content has html, text and images; a block has name, variants and cells
 * ({ row, column, html, text, images }), its own html and text are null.
 */
export function contentFor(json) {
  const base = json?.url || undefined;
  const items = [];
  (json?.sections || []).forEach((section, index) => {
    (section.content || []).forEach((item) => {
      if (item.type === 'block') {
        items.push({
          section: index,
          kind: 'block',
          name: item.name || null,
          variants: item.variants || [],
          html: null,
          text: null,
          images: [],
          ...structuredOf(item.structured),
          cells: (item.rows || []).flatMap((row, r) => (row || []).map((cell, c) => ({
            row: r,
            column: c,
            html: sanitizeHtml(cell, base),
            text: plainText(cell),
            images: imagesOf(cell, base),
          }))),
        });
        return;
      }
      items.push({
        section: index,
        kind: 'default',
        name: null,
        variants: [],
        html: sanitizeHtml(item.html, base),
        text: plainText(item.html),
        images: imagesOf(item.html, base),
        cells: [],
        ...structuredOf(null),
      });
    });
  });
  return {
    title: json?.metadata?.title ?? null,
    description: json?.metadata?.description ?? null,
    lang: json?.lang ?? null,
    metadata: entries(json?.metadata),
    sections: (json?.sections || [])
      .map((section, index) => ({ index, metadata: entries(section.metadata) })),
    items,
  };
}
