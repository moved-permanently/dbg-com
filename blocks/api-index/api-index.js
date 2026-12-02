/**
 * api-index (order 122): the showcase's public API, read from /api/openapi.json when the page
 * loads: the endpoints grouped by tag, each with method, path, summary, its description, the
 * parameters and, for a GET, a working example address. No rows to author (the block is empty).
 * Each endpoint is a <details> (keyboard: Tab to its summary, Enter or Space opens it); the
 * parameter tables scroll sideways in a focusable region. Pure parts: api-index-core.js.
 */
import { loadCSS } from '../../scripts/aem.js';
import { apiUrl, fetchApi } from '../../scripts/api.js';
import { el, pageLang, nextId } from '../../scripts/market.js';
import { endpointGroups, inlineParts, label } from './api-index-core.js';

const SPEC = '/api/openapi.json';

/** text with `code` spans as <code> (no HTML from the description) */
function inline(tag, className, text) {
  const node = el(tag, className);
  inlineParts(text).forEach((p) => node.append(p.code ? el('code', '', p.code) : document.createTextNode(p.text)));
  return node;
}

function parameterTable(endpoint, lang) {
  if (!endpoint.parameters.length) return el('p', 'api-index-none', label('none', lang));
  const table = el('table', 'api-index-params');
  const caption = el('caption', '', `${label('parameters', lang)}: ${endpoint.method} ${endpoint.path}`);
  const head = el('tr');
  ['name', 'in', 'required', 'description', 'example'].forEach((k) => {
    const th = el('th', '', label(k, lang));
    th.scope = 'col';
    head.append(th);
  });
  const thead = el('thead');
  thead.append(head);
  const tbody = el('tbody');
  endpoint.parameters.forEach((p) => {
    const tr = el('tr');
    const name = el('th', '');
    name.scope = 'row';
    name.append(el('code', '', p.name));
    const example = el('td');
    if (p.example !== null) example.append(el('code', '', Array.isArray(p.example) ? p.example.join(', ') : String(p.example)));
    tr.append(name, el('td', '', p.in), el('td', '', label(p.required ? 'yes' : 'no', lang)), inline('td', '', p.description), example);
    tbody.append(tr);
  });
  table.append(caption, thead, tbody);
  const scroll = el('div', 'api-index-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', caption.textContent);
  scroll.append(table);
  return scroll;
}

function endpointItem(endpoint, lang) {
  const item = el('li', 'api-index-endpoint');
  const details = el('details');
  const summary = el('summary');
  summary.append(
    el('span', `api-index-method api-index-method-${endpoint.method.toLowerCase()}`, endpoint.method),
    el('code', 'api-index-path', endpoint.path),
    el('span', 'api-index-summary', endpoint.summary),
  );
  details.append(summary);
  if (endpoint.description) details.append(inline('p', 'api-index-description', endpoint.description));
  details.append(parameterTable(endpoint, lang));
  if (endpoint.example) {
    const p = el('p', 'api-index-try');
    const a = el('a', '', `${label('try', lang)}: ${endpoint.example}`);
    a.href = apiUrl(endpoint.example);
    a.target = '_blank';
    a.rel = 'noopener';
    p.append(a);
    details.append(p);
  }
  item.append(details);
  return item;
}

function render(block, spec, lang) {
  const groups = endpointGroups(spec);
  const count = groups.reduce((n, g) => n + g.endpoints.length, 0);
  const intro = el('p', 'api-index-intro');
  intro.append(el('strong', '', label('endpoints', lang, { n: count, groups: groups.length })), ' ');
  const source = el('a', '', SPEC);
  source.href = apiUrl(SPEC);
  const sourceLine = label('source', lang, { url: '§', version: spec.info?.version || '?' }).split('§');
  intro.append(sourceLine[0], source, sourceLine[1] || '');
  block.replaceChildren(intro);
  groups.forEach((g) => {
    const section = el('section', 'api-index-group');
    const id = nextId('api-index');
    const h = el('h3', '', g.tag);
    h.id = id;
    section.setAttribute('aria-labelledby', id);
    section.append(h);
    if (g.description) section.append(inline('p', 'api-index-group-description', g.description));
    const list = el('ul', 'api-index-endpoints');
    g.endpoints.forEach((e) => list.append(endpointItem(e, lang)));
    section.append(list);
    block.append(section);
  });
}

export default async function decorate(block) {
  loadCSS(`${window.hlx.codeBasePath}/styles/data-blocks.css`);
  const lang = pageLang();
  const status = el('p', 'api-index-status', label('loading', lang));
  status.setAttribute('role', 'status');
  block.replaceChildren(status);
  try {
    render(block, await fetchApi(SPEC), lang);
  } catch (error) {
    status.textContent = label('failed', lang, { message: error?.message || String(error) });
  }
}
