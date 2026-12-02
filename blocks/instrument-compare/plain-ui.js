/**
 * instrument-compare, plain renderer (variant `plain`): the same UI as ./react-ui.js with the DOM
 * and no library, the baseline for what React costs.
 */
import { compareRows, pickBest } from './compare.js';

let seq = 0;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (v === undefined || v === null || v === false) return;
    if (k === 'className') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  });
  node.append(...children.flat().filter((c) => c !== null && c !== undefined));
  return node;
}

export default function render(block, ctx) {
  const { labels, lang, search } = ctx;
  seq += 1;
  const id = `instrument-compare-${seq}`;
  const state = { left: null, right: null, onlyDiff: false };

  const summary = el('p', { className: 'instrument-compare-summary', 'aria-live': 'polite' });
  const tbody = el('tbody');
  const heads = { left: el('th', { scope: 'col' }), right: el('th', { scope: 'col' }) };

  function update() {
    const { left, right } = state;
    const rows = compareRows(left, right, lang);
    const both = Boolean(left && right);
    const differ = rows.filter((r) => !r.same).length;
    summary.textContent = both
      ? labels.differ.replace('{n}', differ).replace('{total}', rows.length)
      : labels.choose;
    heads.left.textContent = left?.name || labels.left;
    heads.right.textContent = right?.name || labels.right;
    const shown = state.onlyDiff && both ? rows.filter((r) => !r.same) : rows;
    tbody.replaceChildren(...shown.map((r) => el(
      'tr',
      { className: both && !r.same ? 'is-different' : undefined },
      el('th', { scope: 'row' }, r.label),
      el('td', {}, r.a),
      el('td', {}, r.b),
    )));
  }

  function picker(side, title, preset) {
    const inputId = `${id}-${side}`;
    const input = el('input', {
      id: inputId, type: 'search', autocomplete: 'off', spellcheck: 'false', value: preset,
    });
    const message = el('p', { className: 'instrument-compare-message', 'aria-live': 'polite' });
    const list = el('ul', { className: 'instrument-compare-hits', 'aria-label': `${labels.hits}: ${title}` });
    list.hidden = true;
    let pending = null;
    let hits = [];

    function drawHits() {
      list.hidden = !hits.length;
      list.replaceChildren(...hits.map((item) => el(
        'li',
        {},
        el(
          'button',
          {
            type: 'button',
            'aria-pressed': String(state[side] === item),
            onClick: () => { state[side] = item; drawHits(); update(); },
          },
          el('span', { className: 'instrument-compare-hit-name' }, item.name),
          el('span', { className: 'instrument-compare-hit-meta' }, [item.isin, item.type, item.venue].filter(Boolean).join(' · ')),
        ),
      )));
    }

    async function run(q, pick) {
      if (!q.trim()) return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      message.textContent = labels.loading;
      try {
        hits = await search(q, controller.signal);
        message.textContent = hits.length ? '' : labels.none;
        if (pick) state[side] = pickBest(hits, q);
        drawHits();
        update();
      } catch (e) {
        if (e?.name !== 'AbortError') message.textContent = labels.error;
      }
    }

    const form = el(
      'form',
      // each picker's search landmark named by its heading (two unnamed search regions: axe
      // landmark-unique, order 133)
      { role: 'search', 'aria-labelledby': `${inputId}-title`, onSubmit: (e) => { e.preventDefault(); run(input.value, false); } },
      el('label', { for: inputId }, labels.search),
      el(
        'div',
        { className: 'instrument-compare-query' },
        input,
        el('button', { type: 'submit', className: 'button primary' }, labels.find),
      ),
    );
    if (preset) run(preset, true);
    return el('div', { className: 'instrument-compare-picker' }, el('h3', { id: `${inputId}-title` }, title), form, message, list);
  }

  const filter = el('input', {
    type: 'checkbox',
    onChange: (e) => { state.onlyDiff = e.target.checked; update(); },
  });
  block.append(
    el(
      'div',
      { className: 'instrument-compare-pickers' },
      picker('left', labels.left, ctx.config.left),
      picker('right', labels.right, ctx.config.right),
    ),
    el(
      'div',
      { className: 'instrument-compare-bar' },
      summary,
      el('label', { className: 'instrument-compare-filter' }, filter, ` ${labels.onlyDiff}`),
    ),
    el(
      'div',
      { className: 'instrument-compare-scroll', tabindex: '0', 'aria-label': labels.caption },
      el(
        'table',
        {},
        el('caption', {}, labels.caption),
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, labels.field), heads.left, heads.right)),
        tbody,
      ),
    ),
  );
  update();
}
