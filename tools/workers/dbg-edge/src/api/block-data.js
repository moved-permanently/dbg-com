/**
 * A structured form of the most used blocks (order 116), next to their cells, for headless
 * clients: /api/content gives each mapped block a `structured` object, GraphQL page content the
 * same fields on its items. The cells (`rows`) stay as they are; a block without a mapping gets
 * no structured form. Read from the authored cells the way the blocks themselves read them
 * (blocks/<name>/<name>.js): by content, not by position, where the block does so.
 *
 * Forms:
 * - items (cards, teaser-grid, stage, lightbox-image: one entry per row; teaser and
 *   further-information: one entry for the block; columns: one per cell, the `quote` variant one
 *   per row): { title, text, image, video, link, links, options, row, column }
 * - links (breadcrumb, sub-navigation): one entry per link, with its list level (0 = top)
 * - accordion: one entry (the item's title and the text of its further cells) and `adopts`, how
 *   many of the following items of the section belong to its panel (default content and tables,
 *   up to the next accordion or any other block, as the block adopts them)
 * - tabs: one entry per tab (title, link to its page or null, current), `panels`: true when the
 *   tabs are in-page and the next sections are their panels (one per tab, in order)
 * - table: { header (the first row when it is bold, else null; an empty first row is spacing
 *   and dropped), rows } as plain text
 * - news-feed: { source, limit, tag, options (every authored row as name and value) }
 * - video: { src (the .mp4), poster (image), title }
 * Counted on 538 published pages of both sites (1 Dec 2026). Pure functions; tests:
 * test/dbg-edge-block-data.test.mjs (fixtures from published pages).
 */
import { plainText, imagesOf } from './page-content.js';
import { decode } from './text.js';

const PER_ROW = ['cards', 'teaser-grid', 'stage', 'lightbox-image'];
const ONE_ITEM = ['teaser', 'further-information'];
const LINKS = ['breadcrumb', 'sub-navigation'];
export const MAPPED_BLOCKS = [...PER_ROW, ...ONE_ITEM, ...LINKS, 'columns', 'accordion', 'tabs', 'table', 'news-feed', 'video'];

const attr = (attrs, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i').exec(attrs || '');
  return m ? decode(m[1]) : null;
};

/** an absolute http(s) URL, or a mailto:/tel: link, else null */
function safeHref(value, base) {
  if (!value) return null;
  const v = value.trim();
  if (/^(mailto|tel):/i.test(v)) return v;
  try {
    const u = new URL(v, base || undefined);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

const isVideo = (href) => /\.mp4(\?|#|$)/i.test(href || '');

/** the links of a fragment: [{ href, label }] (safe URLs only) */
function linksOf(html, base) {
  return [...String(html || '').matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .map(([, attrs, inner]) => ({ href: safeHref(attr(attrs, 'href'), base), label: plainText(inner) }))
    .filter((l) => l.href);
}

const OPTION = /^(blue|white|left|right)(\s+(blue|white|left|right))*$/i;
const onlyLink = (inner) => /^\s*<a\b[^>]*>[\s\S]*?<\/a>\s*$/i.test(inner);
const onlyBoldLink = (inner) => /^\s*<(strong|b)>\s*<a\b[^>]*>[\s\S]*?<\/a>\s*<\/\1>\s*$/i.test(inner);

/**
 * one item from cells: the title is the first heading, else a paragraph that is only a link
 * (a card's title link); the link is the title's link, else the first bold link (the CTA); the
 * text is the rest without the title and the CTAs; a slide's options cell (blue, right) is
 * options, an .mp4 link the video
 */
export function entryOf(cells, base, { row = null, column = null } = {}) {
  const optionCells = cells.filter((c) => OPTION.test(plainText(c)) && !/<(img|a)\b/i.test(c));
  const html = cells.filter((c) => !optionCells.includes(c)).join('\n');
  const heading = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/i.exec(html);
  const paras = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
  let title = null;
  let link = null;
  let rest = html;
  if (heading) {
    title = plainText(heading[2]) || null;
    link = linksOf(heading[2], base)[0] || null;
    rest = rest.replace(heading[0], '');
  } else {
    const p = paras.find(([, inner]) => onlyLink(inner));
    if (p) {
      title = plainText(p[1]) || null;
      link = linksOf(p[1], base)[0] || null;
      rest = rest.replace(p[0], '');
    }
  }
  const ctas = paras.filter(([, inner]) => onlyBoldLink(inner));
  if (!link && ctas.length) link = linksOf(ctas[0][1], base)[0] || null;
  ctas.forEach(([outer]) => { rest = rest.replace(outer, ''); });
  const all = linksOf(html, base);
  rest = rest.replace(/<a\b[^>]*href="[^"]*\.mp4[^"]*"[^>]*>[\s\S]*?<\/a>/gi, '');
  return {
    title,
    text: plainText(rest) || null,
    image: imagesOf(html, base)[0] || null,
    video: all.find((l) => isVideo(l.href))?.href ?? null,
    link,
    links: all.filter((l) => !isVideo(l.href)),
    options: optionCells.flatMap((c) => plainText(c).toLowerCase().split(/\s+/)),
    level: null,
    current: null,
    row,
    column,
  };
}

const bare = (fields) => ({
  title: null,
  text: null,
  image: null,
  video: null,
  link: null,
  links: [],
  options: [],
  level: null,
  current: null,
  row: null,
  column: null,
  ...fields,
});

/** the links of nested lists, each with its level (0 for the outer list) */
function listLinks(html, base) {
  const out = [];
  let depth = 0;
  const re = /<(\/?)(ul|ol)\b[^>]*>|<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  [...String(html || '').matchAll(re)].forEach(([, close, list, attrs, inner]) => {
    if (list) {
      depth += close ? -1 : 1;
      return;
    }
    const href = safeHref(attr(attrs, 'href'), base);
    if (!href) return;
    const label = plainText(inner);
    out.push(bare({ title: label, link: { href, label }, level: Math.max(depth - 1, 0) }));
  });
  return out;
}

const boldOnly = (cell) => /^\s*(<p>)?\s*<(strong|b)>[\s\S]*<\/\2>\s*(<\/p>)?\s*$/i.test(cell);

function tableOf(block) {
  const rows = block.rows || [];
  const texts = rows.map((r) => r.map((c) => plainText(c)));
  let header = null;
  let body = texts;
  const navy = (block.variants || []).includes('head-navy');
  const bold = texts.length && rows[0].every((c, i) => !texts[0][i] || boldOnly(c));
  if (texts.length && texts[0].every((t) => !t)) body = texts.slice(1);
  else if (texts.length && (navy || bold)) [header, ...body] = texts;
  return { header, rows: body };
}

function feedOf(block) {
  const options = (block.rows || []).filter((r) => r.length)
    .map((r) => ({ name: plainText(r[0]).toLowerCase(), value: plainText(r[1] || '') }));
  const get = (name) => options.find((o) => o.name === name)?.value || null;
  const limit = Number.parseInt(get('limit'), 10);
  return {
    source: get('source'), limit: Number.isNaN(limit) ? null : limit, tag: get('tag'), options,
  };
}

/** the structured form of one block, or null when the block has no mapping */
export function blockData(block, base) {
  const { name } = block;
  const rows = block.rows || [];
  if (PER_ROW.includes(name)) return { form: 'items', entries: rows.map((cells, r) => entryOf(cells, base, { row: r })) };
  if (ONE_ITEM.includes(name)) return { form: 'items', entries: rows.length ? [entryOf(rows.flat(), base, { row: 0 })] : [] };
  if (name === 'columns') {
    if ((block.variants || []).includes('quote')) return { form: 'items', entries: rows.map((cells, r) => entryOf(cells, base, { row: r })) };
    return { form: 'items', entries: rows.flatMap((cells, r) => cells.map((c, i) => entryOf([c], base, { row: r, column: i }))) };
  }
  if (LINKS.includes(name)) return { form: 'links', entries: listLinks(rows.flat().join('\n'), base) };
  if (name === 'accordion') {
    const [first = '', ...more] = rows.flat();
    const entries = rows.length ? [bare({ title: plainText(first) || null, text: plainText(more.join('\n')) || null })] : [];
    return { form: 'accordion', entries, adopts: 0 };
  }
  if (name === 'tabs') {
    const entries = rows.map((cells) => {
      const cell = cells.join('\n');
      const link = linksOf(cell, base)[0] || null;
      return bare({ title: plainText(cell) || null, link, current: !link && /<(strong|b)>/i.test(cell) });
    });
    return { form: 'tabs', entries, panels: (block.variants || []).includes('panels') };
  }
  if (name === 'table') return { form: 'table', table: tableOf(block) };
  if (name === 'news-feed') return { form: 'news-feed', feed: feedOf(block) };
  if (name === 'video') {
    const html = rows.flat().join('\n');
    const heading = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/i.exec(html);
    return {
      form: 'video',
      video: {
        src: linksOf(html, base).find((l) => isVideo(l.href))?.href ?? null,
        poster: imagesOf(html, base)[0] || null,
        title: heading ? plainText(heading[2]) || null : null,
      },
    };
  }
  return null;
}

/** how many items after `i` an accordion's panel adopts: default content and tables */
const adopted = (content, i) => {
  let n = 0;
  for (let k = i + 1; k < content.length; k += 1) {
    const c = content[k];
    if (c.type === 'block' && c.name !== 'table') break;
    n += 1;
  }
  return n;
};

/** the sections of /api/content with `structured` on every mapped block */
export function structuredBlocks(sections, base) {
  return (sections || []).map((section) => ({
    ...section,
    content: (section.content || []).map((c, i, content) => {
      if (c.type !== 'block') return c;
      const data = blockData(c, base);
      if (!data) return c;
      if (data.form === 'accordion') data.adopts = adopted(content, i);
      return { ...c, structured: data };
    }),
  }));
}
