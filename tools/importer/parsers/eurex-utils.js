/* eslint-disable */
/* global WebImporter */
/**
 * Shared helpers for the Eurex (www.eurex.com, "dbx" design system) parsers.
 * Every parser maps a Eurex component onto an EXISTING dbg-com block; these helpers build the
 * block tables and convert the components that also appear nested (news lists, price tables,
 * rich text tables, link lists) so that tabs panels can reuse them.
 */

export const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

/** a block table: name row (e.g. 'Teaser-grid (cols-3)') then rows of cells */
export function block(document, name, rows) {
  return WebImporter.DOMUtils.createTable([[name], ...rows], document);
}

export function p(document, content) {
  const el = document.createElement('p');
  if (typeof content === 'string') el.textContent = content;
  else if (content) el.append(content);
  return el;
}

export function link(document, href, text) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  return a;
}

/** a bold link alone in its paragraph: decorated as a button by scripts.js */
export function cta(document, a) {
  const strong = document.createElement('strong');
  const clone = link(document, a.getAttribute('href'), txt(a));
  strong.append(clone);
  return p(document, strong);
}

export function heading(document, level, text, href) {
  const h = document.createElement(`h${level}`);
  if (href) h.append(link(document, href, text));
  else h.textContent = text;
  return h;
}

/** background-image url of an element (inline style), as an <img> */
export function bgImage(document, el) {
  const nodes = [el, ...el.querySelectorAll('[style*="background"]')];
  for (const n of nodes) {
    const style = n.getAttribute('style') || '';
    const m = style.match(/url\(\s*(['"])(.*?)\1\s*\)/) || style.match(/url\(\s*()([^)\s]+)\s*\)/);
    if (m) {
      const img = document.createElement('img');
      img.src = new URL(m[2], 'https://www.eurex.com').href;
      img.alt = '';
      return img;
    }
  }
  return null;
}

export function frag(document, nodes) {
  const f = document.createElement('div');
  nodes.filter(Boolean).forEach((n) => f.append(n));
  return f;
}

export const hr = (document) => document.createElement('hr');

/** dbx news list (aside.dbx-news-list) -> news-list block + the "All ..." link */
export function newsList(document, el) {
  const rows = [...el.querySelectorAll('li.dbx-news-list__lst-item, .dbx-news')]
    .filter((li) => !li.parentElement.closest('.dbx-news'))
    .filter((li, i, all) => !all.some((o) => o !== li && o.contains(li)))
    .map((li) => {
      const a = li.querySelector('a.dbx-news__link, a');
      if (!a) return null;
      const dates = [...li.querySelectorAll('.dbx-news__line-date')].map(txt);
      const date = dates.length ? dates[dates.length - 1] : '';
      const cat = txt(li.querySelector('.dbx-news__line-cat'));
      const right = frag(document, [heading(document, 3, txt(a), a.getAttribute('href'))]);
      const meta = [cat, ...dates.slice(0, -1)].filter(Boolean).join(' · ');
      if (meta) right.append(p(document, meta));
      return [p(document, date), right];
    })
    .filter(Boolean);
  const out = [];
  if (rows.length) out.push(block(document, 'News-list', rows));
  const more = el.querySelector('a.dbx-link__large-link');
  if (more) out.push(cta(document, more));
  return out;
}

/** a plain <table> (prices table, rich text table) -> table block; header cells kept bold */
/**
 * The colours of a www rich-text table as Table variants (styles/eurex.css): a header row whose
 * cells with text are all navy (eurexTableBlue) or green (eurexTableGreen), body cells with text
 * all grey (eurexTableGrey); empty spacer cells (LTIR's three strategy boxes) do not count.
 * rows: [[{ cls, text }]], one entry per cell.
 */
export function tableTone(rows) {
  const filled = (row) => (row || []).filter((c) => c.text);
  const all = (cells, name) => cells.length > 0 && cells.every((c) => new RegExp(`\\b${name}\\b`).test(c.cls || ''));
  const head = filled(rows[0]);
  const body = rows.slice(1).flatMap(filled);
  const out = [];
  if (all(head, 'eurexTableBlue')) out.push('head-navy');
  else if (all(head, 'eurexTableGreen')) out.push('head-green');
  if (all(body, 'eurexTableGrey')) out.push('cells-grey');
  return out;
}

/**
 * www's column widths of a rich-text table (each cell's table-col-perc-N, in percent) as the
 * table block's w- variant: LTIR's narrow spacer columns, FTSE's wide product column. Equal,
 * missing or partial widths give '' (the table splits evenly anyway).
 */
export function tableWidths(classes) {
  const nums = (classes || []).map((c) => (/\btable-col-perc-(\d+)\b/.exec(c || '') || [])[1]);
  if (nums.length < 2 || nums.some((n) => !n)) return '';
  return new Set(nums).size > 1 ? `w-${nums.join('-')}` : '';
}

/**
 * Where each row's cells go when cells span rows (rowspan, given per cell; missing or below 1
 * counts as 1): per row, the source cell index for every column, -1 where a cell from a row
 * above still covers the column (the table block has no rowspan: that slot stays empty).
 */
export function spanSlots(spans) {
  const covered = []; // per column: the rows below still covered by a cell above
  return spans.map((row) => {
    const out = [];
    let col = 0;
    const skipCovered = () => {
      while ((covered[col] || 0) > 0) {
        covered[col] -= 1;
        out.push(-1);
        col += 1;
      }
    };
    row.forEach((span, i) => {
      skipCovered();
      covered[col] = Math.max(1, Math.floor(Number(span)) || 1) - 1;
      out.push(i);
      col += 1;
    });
    // columns after the row's last cell that a cell above still covers
    const last = covered.reduce((a, c, i) => (c > 0 && i >= col ? i : a), -1);
    for (; col <= last; col += 1) {
      if (covered[col] > 0) covered[col] -= 1;
      out.push(-1);
    }
    return out;
  });
}

export function tableBlock(document, table, variant = '') {
  // www's online market statistics: the first column holds the expand toggles (a background arrow
  // and ">", a hidden input on the total rows); it goes once the rows are aligned below. The table
  // shows every row anyway
  const toggleColumn = !!table.querySelector('.toggleIndicator');
  if (toggleColumn) {
    // a row under a toggle that spans two rows carries one more (hidden) toggle cell: www does not
    // place it, nor do we
    let covered = 0;
    [...table.querySelectorAll('tr')].forEach((tr) => {
      const first = tr.firstElementChild;
      if (covered > 0 && first && first.classList.contains('toggleIndicator')) first.remove();
      else if (first && first.classList.contains('toggleIndicator')) covered = Math.max(1, +(first.getAttribute('rowspan') || 1));
      covered -= 1;
    });
  }
  const tone = tableTone([...table.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => ({
    cls: td.className || '', text: !!(txt(td) || td.querySelector('img, a')),
  }))));
  const slots = spanSlots([...table.querySelectorAll('tr')]
    .map((tr) => [...tr.children].map((td) => +(td.getAttribute('rowspan') || 1))));
  const rows = [...table.querySelectorAll('tr')].map((tr, r) => {
    const cells = [...tr.children].map((td) => {
      const cell = document.createElement('div');
      const isHead = td.tagName === 'TH';
      const content = [...td.childNodes];
      if (isHead) {
        const strong = document.createElement('strong');
        strong.textContent = txt(td);
        cell.append(strong);
      } else {
        content.forEach((n) => cell.append(n));
      }
      return cell;
    });
    // a column a cell above still spans stays empty in this row
    const row = slots[r].map((i) => (i < 0 ? '' : cells[i]));
    return toggleColumn ? row.slice(1) : row;
  });
  if (!rows.length) return null;
  const width = Math.max(...rows.map((r) => r.length));
  rows.forEach((r) => { while (r.length < width) r.push(''); });
  const trs = [...table.querySelectorAll('tr')];
  const widest = trs.reduce((a, tr) => (tr.children.length > (a ? a.children.length : 0) ? tr : a), null);
  const widths = widest ? tableWidths([...widest.children].map((td) => td.className || '')) : '';
  const variants = [variant, widths, ...tone].filter(Boolean).join(', ');
  return block(document, variants ? `Table (${variants})` : 'Table', rows);
}

/**
 * The section style of a row of in-page tabs beside a link list: side-by-side, plus aside-left
 * when the list comes first on www (German home: Produkte left of Preise; styles/eurex.css)
 */
export function sideBySideStyle(asideFirst = false) {
  return asideFirst ? 'side-by-side, aside-left' : 'side-by-side';
}

/** aside.dbx-linklist -> further-information block (heading + list of links) */
export function linkList(document, el) {
  const cell = document.createElement('div');
  const h = el.querySelector('h2, h3, .dbx-linklist__heading');
  if (h) cell.append(heading(document, 2, txt(h)));
  const ul = document.createElement('ul');
  el.querySelectorAll('li a').forEach((a) => {
    const li = document.createElement('li');
    li.append(link(document, a.getAttribute('href'), txt(a)));
    ul.append(li);
  });
  cell.append(ul);
  return block(document, 'Further-information', [[cell]]);
}

/** a dbx-card -> the cells of a teaser-grid card: [image?] and body */
/**
 * Whether a card's picture goes into the teaser: navy (highlight) and plain light (default) cards
 * have none on www, a picture card has one, light or not (order 156: Derivatives Insights Asia)
 */
export function cardKeepsPicture(classes) {
  const c = new Set(classes || []);
  if (c.has('dbx-card--picture') || c.has('dbx-card--background')) return true;
  return !c.has('dbx-card--highlight') && !c.has('dbx-card--default');
}

/** a heading's markup with its line breaks as spaces ("Global Markets<br>Asian Perspective") */
export function breaksAsSpaces(html) {
  return String(html || '').replace(/\s*<br\s*\/?>\s*/gi, ' ');
}

/**
 * Columns of a dbx row that each hold a card group of one card (TRF Focus Day: video cards two per
 * row) form one teaser row of that many columns; otherwise 0 and each group stays as it is
 * (order 160)
 */
export function cardGroupColumns(cardsPerColumn, headed = []) {
  const n = (cardsPerColumn || []).length;
  // merged, all but the first group's heading would be lost (order 193): headed groups stay apart
  if ((headed || []).some(Boolean)) return 0;
  return n >= 2 && n <= 4 && cardsPerColumn.every((c) => c === 1) ? n : 0;
}

/**
 * a card group's own heading (section.dbx-card-group > header .dbx-card-group__heading; order 193:
 * it was dropped with the header, Frankfurt 2022 sessions lost its Highlights and six streams):
 * { level, text } at www's level (2 to 4), null without words. Tests:
 * test/eurex-card-group-heading.test.mjs
 */
export function cardGroupHeading(text, tagName) {
  const words = String(text || '').replace(/\s+/g, ' ').trim();
  if (!words) return null;
  const m = /^h([1-6])$/i.exec(String(tagName || ''));
  const level = m ? Math.min(Math.max(Number(m[1]), 2), 4) : 2;
  return { level, text: words };
}

/**
 * whether a link goes to a video file (.mp4, .webm, .mov, .m4v; order 193: the "(MP4)" link the
 * cleanup makes of a www video card's player). Tests: test/eurex-card-video-link.test.mjs
 */
export function isVideoFileLink(href) {
  if (!href) return false;
  let pathname = '';
  try { pathname = new URL(String(href), 'https://www.eurex.com').pathname; } catch (e) { return false; }
  return /\.(mp4|webm|mov|m4v)$/i.test(pathname);
}

export function cardCells(document, card) {
  const img = card.querySelector('img') || bgImage(document, card);
  const body = document.createElement('div');
  const tag = card.querySelector('.dbx-tagline__text, .dbx-tagline');
  if (tag && txt(tag)) body.append(p(document, txt(tag)));
  const h = card.querySelector('h2.dbx-card__heading, .dbx-card__heading h2, h3.dbx-card__heading') || card.querySelector('h2, h3');
  const hLink = card.querySelector('a.dbx-card__heading');
  // a heading without text (video cards) would be a nameless link: leave it out
  if (h && txt(h)) {
    // a line break between the title's words is a space, not nothing
    const t = document.createElement('div');
    t.innerHTML = breaksAsSpaces(h.innerHTML);
    body.append(heading(document, 3, txt(t), hLink && hLink.getAttribute('href')));
  }
  const short = card.querySelector('.dbx-card__short-text');
  // several paragraphs (FTSE, Country: a bold subtitle, then the text) stay apart; a paragraph
  // that is all bold stays bold; one paragraph as before
  const paras = short ? [...short.querySelectorAll('p')].filter((x) => txt(x)) : [];
  if (paras.length > 1) {
    paras.forEach((x) => {
      const bold = x.children.length === 1 && /^(STRONG|B)$/.test(x.firstElementChild.tagName) && txt(x.firstElementChild) === txt(x);
      const strong = document.createElement('strong');
      strong.textContent = txt(x);
      body.append(p(document, bold ? strong : txt(x)));
    });
  } else if (short && txt(short)) body.append(p(document, txt(short)));
  card.querySelectorAll('a.dbx-link--cta-btn, .space-cta a').forEach((a) => body.append(cta(document, a)));
  // a video card that plays a file (T7 Release 9.0's screencast): the cleanup left its poster and a
  // link to the file; the poster is the card's picture, the link stays in its text (order 193)
  card.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href');
    if (!isVideoFileLink(href) || [...body.querySelectorAll('a')].some((x) => x.getAttribute('href') === href)) return;
    body.append(p(document, a.cloneNode(true)));
  });
  const cells = [];
  if (img && cardKeepsPicture([...card.classList])) cells.push(img);
  cells.push(body);
  return cells;
}

/** dbx rich text -> default content: p--heading-N paragraphs become headings */
export function richHeadings(document, root) {
  root.querySelectorAll('p[class*="p--heading-"]').forEach((para) => {
    const n = Number((para.className.match(/p--heading-(\d)/) || [])[1] || 1);
    const h = heading(document, Math.min(n + 1, 4), txt(para));
    para.replaceWith(h);
  });
}

/** a data block that another team builds: a marked placeholder with key | value rows */
export function dataBlock(document, name, rows) {
  return block(document, name, rows.map(([k, v]) => [k, v]));
}

/** dbx accordion items -> one accordion block per item (title | content); tables follow as table blocks */
export function accordion(document, el) {
  const out = [];
  // only this accordion's own items: an accordion nested in an item's panel (Trader admission:
  // the exam centres under Trader Examination) stays in that panel, its titles as h3; it was
  // flattened into the outer accordion. Their titles become bold labels over their text (a
  // compact list of the centres and their dates), not headings
  [...el.querySelectorAll('.dbx-accordion__title')].filter((t) => t.closest('.dbx-accordion') === el).forEach((t) => {
    const content = t.nextElementSibling;
    const cell = document.createElement('div');
    const tables = [];
    if (content) {
      content.querySelectorAll('.dbx-accordion__title').forEach((nt) => {
        const label = document.createElement('p');
        const b = document.createElement('strong');
        b.textContent = txt(nt);
        label.append(b);
        nt.replaceWith(label);
      });
      content.querySelectorAll('table').forEach((tb) => { tables.push(tb); tb.remove(); });
      richHeadings(document, content);
      // text blocks and pictures in their order (the portraits on Management Boards)
      [...content.querySelectorAll('p, ul, ol, h2, h3, h4, picture, img')]
        .filter((n) => !n.parentElement.closest('p, ul, ol, h2, h3, h4, picture'))
        .filter((n) => (/^(PICTURE|IMG)$/.test(n.tagName) ? !!(n.tagName === 'IMG' ? n : n.querySelector('img')) : txt(n)))
        .forEach((n) => cell.append(n));
      // the source's alt texts here are file names (_DSC5644, Eurex-M50-0058_03_ECIrgbV2.tiff_…,
      // some naming another person) or empty: the item's title (the person) instead
      cell.querySelectorAll('img').forEach((img) => {
        const alt = img.getAttribute('alt') || '';
        if (!alt.trim() || /_|\d{3,}|\.(tiff?|jpe?g|png)\b/i.test(alt)) img.setAttribute('alt', txt(t));
      });
    }
    out.push(block(document, 'Accordion', [[p(document, txt(t))], ...(txt(cell) || cell.querySelector('img') ? [[cell]] : [])]));
    tables.forEach((tb) => { const b = tableBlock(document, tb); if (b) out.push(b); });
  });
  return out;
}

/** the React quotes app on a futures product page -> futures-prices placeholder (data block) */
export function futuresPrices(document, product, lang = 'en') {
  return [heading(document, 2, importWords(lang).quotes), dataBlock(document, 'Futures-prices', [['product', product]])];
}

/** convert Eurex components nested inside a container (tabs panels) in place */
export function convertInner(document, root, ctx = {}) {
  // accordions first: their titles are buttons (removed with the other buttons below, the titles
  // came out empty: DAX, Crypto, Asia Markets Hub, Trading activity)
  root.querySelectorAll('.dbx-accordion').forEach((a) => a.replaceWith(frag(document, accordion(document, a))));
  root.querySelectorAll('.consent-layover, .accept-cookies-link-container, button').forEach((n) => n.remove());
  root.querySelectorAll('aside.dbx-news-list').forEach((a) => a.replaceWith(frag(document, newsList(document, a))));
  root.querySelectorAll('.dbx-prices-table').forEach((pt) => {
    const t = pt.querySelector('table');
    const b = t && tableBlock(document, t);
    pt.replaceWith(frag(document, [b, ctx.asOf ? p(document, ctx.asOf) : null]));
  });
  root.querySelectorAll('aside.dbx-linklist').forEach((a) => a.replaceWith(linkList(document, a)));
  richHeadings(document, root);
}

/* ---------- section styles from www (order 120; drawn by styles/eurex.css) ---------- */

/**
 * The side www floats a rich-text picture to (figure.float--left / --right: the F7 vendors'
 * logos, Reference data API), '' for a picture on its own line; such a section gets the style
 * `picture-beside-text`
 */
export function pictureSide(className) {
  const m = /(?:^|\s)float--(left|right)(?:\s|$)/.exec(String(className || ''));
  return m ? m[1] : '';
}

/**
 * true for a www row of exactly two half columns that each hold an accordion (F7 MiFID FAQ:
 * General MiFID II, the throttling solution); cols: per column its class and whether it holds an
 * accordion. Such a pair gets a section of its own with the style `accordion-columns`
 */
export function isAccordionPair(cols) {
  return cols.length === 2
    && cols.every((c) => /(?:^|\s)dbx-col-xl-6(?:\s|$)/.test(c.cls || '') && c.accordion);
}

/**
 * true for a tab panel of labels and lists of links only (Archive: T7 Releases, Member Section
 * Releases): www shows those links bold, without underline; the panel's section gets the style
 * `link-lists`. parts: the panel's text parts in order, kind heading | list | text, a list with
 * linkOnly when each of its items is one link and nothing else
 */
export function isLinkListPanel(parts) {
  return parts.some((x) => x.kind === 'list')
    && parts.every((x) => x.kind === 'heading' || (x.kind === 'list' && x.linkOnly));
}

/**
 * true when a www product page has the full order book fragment (its noscript iframe
 * …/{id}!fullOrderBook: futures such as FDAX, FBEU); such a page gets the futures-prices block,
 * whatever the product (order 126: the Worker's products sheet decides which codes answer).
 * Options pages (option-prices) have none.
 */
export function hasOrderBook(html) {
  return /\/ex-(en|de)\/[^"'\s<>]+!fullOrderBook/.test(String(html || ''));
}

/* ---------- the importer's own words in the page language (order 137: German Eurex) ---------- */

/** the language of a www.eurex.com page by its folder: 'de' for /ex-de, else 'en' */
export function importLang(url) {
  let path = '';
  try { path = new URL(String(url || ''), 'https://www.eurex.com').pathname; } catch (e) { path = ''; }
  return /^\/ex-de(\/|$)/.test(path) ? 'de' : 'en';
}

const WORDS = {
  en: {
    quotes: 'Quotes', onWww: (label) => `${label} on www.eurex.com`, chartOnWww: 'Chart on www.eurex.com', month: 'Month',
    memberOf: 'A member of',
    formOnWww: 'Form on www.eurex.com',
    allOnWww: (n) => (n ? `All ${n} results on www.eurex.com` : 'All results on www.eurex.com'),
  },
  de: {
    quotes: 'Kurse', onWww: (label) => `${label} auf www.eurex.com`, chartOnWww: 'Chart auf www.eurex.com', month: 'Monat',
    memberOf: 'Ein Unternehmen der',
    formOnWww: 'Zum Formular auf www.eurex.com',
    allOnWww: (n) => (n ? `Alle ${n} Ergebnisse auf www.eurex.com` : 'Alle Ergebnisse auf www.eurex.com'),
  },
};

/** the importer's labels for a language (unknown: English) */
export const importWords = (lang) => WORDS[lang] || WORDS.en;

/** the note under a static snapshot of www's prices, at the import moment d */
export function snapshotLine(lang, d = new Date()) {
  const de = lang === 'de';
  const when = d.toLocaleString(de ? 'de-DE' : 'en-GB', {
    timeZone: 'Europe/Berlin', day: '2-digit', month: de ? '2-digit' : 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  return de
    ? `Momentaufnahme der Kurse auf www.eurex.com, ${when} MEZ (nicht aktualisiert).`
    : `Snapshot of www.eurex.com prices, ${when} CET (not updated).`;
}
