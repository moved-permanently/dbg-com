/**
 * content-api: shows a published page as JSON from /api/content/{path} and, next to it, the same
 * page drawn from that JSON alone by a small renderer of its own (no site code, no site styles).
 * Rows (all optional): `path | /dbg-de/investor-relations`, `brand | dbg` (pages in the picker).
 * The chosen page is kept in the address (?path=…).
 */
import { loadCSS } from '../../scripts/aem.js';
import { apiUrl, fetchApi } from '../../scripts/api.js';
import {
  el, pageLang, readRows, renderSource, renderError, nextId,
} from '../../scripts/market.js';
import {
  contentApiPath, pageOptions, toViewModel, foldSections, safeUrl, codeSample, timingLine, label,
} from './view-model.js';

const DEFAULT_PATH = '/dbg-de/investor-relations';
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'SVG',
  'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'SOURCE', 'VIDEO', 'AUDIO', 'CANVAS']);
const KEEP = Object.fromEntries([
  ['P', 'p'], ['UL', 'ul'], ['OL', 'ol'], ['LI', 'li'], ['STRONG', 'strong'], ['B', 'strong'],
  ['EM', 'em'], ['I', 'em'], ['BR', 'br'], ['SUP', 'sup'], ['SUB', 'sub'],
  ['BLOCKQUOTE', 'blockquote'], ['HR', 'hr'],
]);

/* the independent renderer: an allow-list of elements rebuilt from inert parsed HTML */
function convert(node, base) {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
  if (node.nodeType !== Node.ELEMENT_NODE || DROP.has(node.tagName)) return null;
  const children = (target) => {
    node.childNodes.forEach((child) => {
      const out = convert(child, base);
      if (out) target.append(out);
    });
    return target;
  };
  const heading = /^H([1-6])$/.exec(node.tagName);
  if (heading) {
    const level = Number(heading[1]);
    return children(el(`h${Math.min(6, level + 2)}`, `is-h${level}`));
  }
  if (node.tagName === 'A') {
    const href = safeUrl(node.getAttribute('href'), base);
    if (!href) return children(el('span'));
    const a = children(el('a'));
    a.href = href;
    return a;
  }
  if (node.tagName === 'PICTURE') {
    const img = node.querySelector('img');
    return img ? convert(img, base) : null;
  }
  if (node.tagName === 'IMG') {
    const src = safeUrl(node.getAttribute('src'), base);
    if (!src || !/^https?:/.test(src)) return null;
    const img = el('img');
    img.src = src;
    img.alt = node.getAttribute('alt') || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    return img;
  }
  if (KEEP[node.tagName]) return children(el(KEEP[node.tagName]));
  return children(document.createDocumentFragment());
}

const parser = new DOMParser();
function renderHtml(html, base) {
  const doc = parser.parseFromString(html, 'text/html');
  const fragment = document.createDocumentFragment();
  doc.body.childNodes.forEach((node) => {
    const out = convert(node, base);
    if (out) fragment.append(out);
  });
  return fragment;
}

function renderBox(item, base, lang, nth = 1) {
  const box = el('section', 'content-api-box');
  // a second box of the same block is numbered: each region needs its own name (order 133, axe
  // landmark-unique: two news-list boxes on the content-as-API page)
  const name = nth > 1 ? `${item.label} (${nth})` : item.label;
  box.setAttribute('aria-label', label('blockBox', lang, { name }));
  const head = el('p', 'content-api-box-name');
  head.append(
    el('code', '', item.label),
    el('span', 'content-api-box-size', label('rows', lang, { rows: item.rows.length, cols: item.columns })),
  );
  const cells = el('div', 'content-api-cells');
  cells.style.setProperty('--content-api-cols', Math.max(1, item.columns));
  item.rows.forEach((row) => {
    for (let i = 0; i < Math.max(1, item.columns); i += 1) {
      const cell = el('div', 'content-api-cell');
      if (row[i]) cell.append(renderHtml(row[i], base));
      cells.append(cell);
    }
  });
  box.append(head, cells);
  return box;
}

function renderPage(vm, lang) {
  const base = vm.url || window.location.href;
  const bar = el('div', 'content-api-bar');
  const link = el('a', '', vm.url || vm.path);
  const href = safeUrl(vm.url, window.location.href);
  if (href) link.href = href;
  bar.append(el('span', 'content-api-bar-title', vm.title || vm.path), link);
  const body = el('div', 'content-api-page');
  const seen = {};
  vm.sections.forEach((section) => {
    const wrap = el('div', 'content-api-section');
    wrap.append(el('p', 'content-api-section-label', `${label('section', lang)} ${section.number}`));
    section.items.forEach((item) => {
      if (item.kind === 'block') {
        seen[item.label] = (seen[item.label] || 0) + 1;
        wrap.append(renderBox(item, base, lang, seen[item.label]));
      } else {
        const text = el('div', 'content-api-text');
        text.append(renderHtml(item.html, base));
        wrap.append(text);
      }
    });
    body.append(wrap);
  });
  return [bar, body];
}

function renderJson(target, answer, lang) {
  target.replaceChildren();
  foldSections(answer, lang).forEach((part) => {
    const details = el('details', 'content-api-part');
    details.open = part.open;
    const code = el('code', '', part.json);
    const pre = el('pre');
    // a long answer scrolls inside its box: reachable by keyboard (axe scrollable-region-focusable)
    pre.tabIndex = 0;
    pre.append(code);
    details.append(el('summary', '', part.label), pre);
    target.append(details);
  });
}

export default function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const config = readRows(block);
  const brand = (config.brand || 'dbg').toLowerCase();
  const fromAddress = new URLSearchParams(window.location.search).get('path');
  const usable = (v) => typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && contentApiPath(v);
  let path = [fromAddress, config.path, DEFAULT_PATH].find(usable);
  const ids = { pick: nextId('content-api-pick'), json: nextId('content-api-json'), page: nextId('content-api-page') };

  /* picker */
  const picker = el('div', 'content-api-picker');
  const pickLabel = el('label', '', label('pick', lang));
  pickLabel.htmlFor = ids.pick;
  const select = el('select');
  select.id = ids.pick;
  const open = el('a', 'content-api-open', label('open', lang));
  picker.append(pickLabel, select, open);

  /* columns */
  const jsonCol = el('div', 'content-api-col is-json');
  const jsonHead = el('h2', '', label('json', lang));
  jsonHead.id = ids.json;
  const tools = el('div', 'content-api-tools');
  const openAll = el('button', 'content-api-tool', label('openAll', lang));
  const closeAll = el('button', 'content-api-tool', label('closeAll', lang));
  openAll.type = 'button';
  closeAll.type = 'button';
  tools.append(openAll, closeAll);
  const parts = el('div', 'content-api-parts');
  jsonCol.append(jsonHead, tools, parts);

  const pageCol = el('div', 'content-api-col is-page');
  const pageHead = el('h2', '', label('rendered', lang));
  pageHead.id = ids.page;
  const frame = el('div', 'content-api-frame');
  frame.setAttribute('role', 'region');
  frame.setAttribute('aria-labelledby', ids.page);
  frame.tabIndex = 0;
  pageCol.append(pageHead, el('p', 'content-api-note', label('renderedNote', lang)), frame);

  const columns = el('div', 'content-api-columns');
  columns.append(jsonCol, pageCol);

  /* code and timing */
  const codeWrap = el('div', 'content-api-code');
  const codeHead = el('h2', '', label('code', lang));
  const codeEl = el('code');
  const codePre = el('pre');
  codePre.tabIndex = 0;
  codePre.append(codeEl);
  const copy = el('button', 'content-api-tool', label('copy', lang));
  copy.type = 'button';
  const timing = el('p', 'content-api-timing');
  timing.setAttribute('role', 'status');
  codeWrap.append(codeHead, codePre, copy, timing);

  const status = el('p', 'data-loading', label('loading', lang));
  parts.append(status);
  block.append(picker, columns, codeWrap);

  openAll.addEventListener('click', () => parts.querySelectorAll('details').forEach((d) => { d.open = true; }));
  closeAll.addEventListener('click', () => parts.querySelectorAll('details').forEach((d) => { d.open = false; }));
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(codeEl.textContent);
      copy.textContent = label('copied', lang);
      setTimeout(() => { copy.textContent = label('copy', lang); }, 2000);
    } catch { /* clipboard blocked: the code stays selectable */ }
  });

  let request = 0;
  async function load() {
    const apiPath = contentApiPath(path);
    if (!apiPath) return;
    request += 1;
    const mine = request;
    block.setAttribute('aria-busy', 'true');
    open.href = safeUrl(path, window.location.href) || '#';
    codeEl.textContent = codeSample(new URL(apiUrl(apiPath), window.location.href).href);
    const started = performance.now();
    try {
      const answer = await fetchApi(apiPath);
      const ms = performance.now() - started;
      if (mine !== request) return;
      renderJson(parts, answer, lang);
      frame.replaceChildren(...renderPage(toViewModel(answer), lang));
      frame.scrollTop = 0;
      timing.textContent = timingLine(ms, answer.meta?.tookMs, lang);
      status.remove();
      renderSource(block, answer.meta, lang);
      renderError(block, null);
    } catch (error) {
      if (mine !== request) return;
      status.remove();
      parts.replaceChildren();
      frame.replaceChildren(el('p', 'content-api-empty', label('error', lang)));
      timing.textContent = '';
      renderError(block, error, lang, false);
    } finally {
      if (mine === request) block.removeAttribute('aria-busy');
    }
  }

  const fill = (groups) => {
    select.replaceChildren();
    const known = groups.some((g) => g.options.some((o) => o.value === path));
    if (!known) {
      const option = el('option', '', path);
      option.value = path;
      select.append(option);
    }
    groups.forEach((group) => {
      const optgroup = el('optgroup');
      optgroup.label = group.label;
      group.options.forEach((o) => {
        const option = el('option', '', o.label);
        option.value = o.value;
        optgroup.append(option);
      });
      select.append(optgroup);
    });
    select.value = path;
  };
  fill([]);
  fetchApi(`/api/search-index.json?brand=${encodeURIComponent(brand)}`)
    .then((index) => fill(pageOptions(index.items, brand, lang)))
    .catch(() => picker.append(el('p', 'content-api-note', label('noIndex', lang))));

  select.addEventListener('change', () => {
    path = select.value;
    const params = new URLSearchParams(window.location.search);
    params.set('path', path);
    window.history.replaceState(null, '', `${window.location.pathname}?${params}${window.location.hash}`);
    load();
  });

  load();
}
