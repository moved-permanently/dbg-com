/**
 * instrument-compare, React renderer: React and ReactDOM 18 (vendored production UMD builds,
 * MIT, see ./vendor/*.LICENSE.txt) load only when a page has this block. No JSX: createElement.
 */
import { loadScript } from '../../scripts/aem.js';
import { compareRows, pickBest } from './compare.js';

let seq = 0;

export default async function render(block, ctx) {
  const base = `${window.hlx.codeBasePath}/blocks/instrument-compare/vendor`;
  await loadScript(`${base}/react.production.min.js`);
  await loadScript(`${base}/react-dom.production.min.js`);
  const { React, ReactDOM } = window;
  const h = React.createElement;
  const {
    useState, useEffect, useRef, useMemo,
  } = React;
  const { labels, lang, search } = ctx;
  seq += 1;
  const id = `instrument-compare-${seq}`;

  function Picker({
    side, title, preset, value, onPick,
  }) {
    const [query, setQuery] = useState(preset);
    const [hits, setHits] = useState([]);
    const [status, setStatus] = useState(preset ? 'loading' : 'idle');
    const pending = useRef(null);

    async function run(q, pick) {
      if (!q.trim()) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      setStatus('loading');
      try {
        const items = await search(q, controller.signal);
        setHits(items);
        setStatus(items.length ? 'idle' : 'none');
        if (pick) onPick(pickBest(items, q));
      } catch (e) {
        if (e?.name !== 'AbortError') setStatus('error');
      }
    }

    useEffect(() => {
      if (preset) run(preset, true);
      return () => pending.current?.abort();
    }, []);

    const inputId = `${id}-${side}`;
    const message = { loading: labels.loading, none: labels.none, error: labels.error }[status];
    return h(
      'div',
      { className: 'instrument-compare-picker' },
      h('h3', { id: `${inputId}-title` }, title),
      h(
        'form',
        {
          role: 'search',
          'aria-labelledby': `${inputId}-title`,
          onSubmit: (e) => { e.preventDefault(); run(query, false); },
        },
        h('label', { htmlFor: inputId }, labels.search),
        h(
          'div',
          { className: 'instrument-compare-query' },
          h('input', {
            id: inputId,
            type: 'search',
            autoComplete: 'off',
            spellCheck: false,
            value: query,
            onChange: (e) => setQuery(e.target.value),
          }),
          h('button', { type: 'submit', className: 'button primary' }, labels.find),
        ),
      ),
      h('p', { className: 'instrument-compare-message', 'aria-live': 'polite' }, message || ''),
      hits.length ? h(
        'ul',
        { className: 'instrument-compare-hits', 'aria-label': `${labels.hits}: ${title}` },
        hits.map((item, index) => h(
          'li',
          { key: `${item.isin}-${index}` },
          h(
            'button',
            {
              type: 'button',
              'aria-pressed': value === item,
              onClick: () => onPick(item),
            },
            h('span', { className: 'instrument-compare-hit-name' }, item.name),
            h('span', { className: 'instrument-compare-hit-meta' }, [item.isin, item.type, item.venue].filter(Boolean).join(' · ')),
          ),
        )),
      ) : null,
    );
  }

  function App() {
    const [left, setLeft] = useState(null);
    const [right, setRight] = useState(null);
    const [onlyDiff, setOnlyDiff] = useState(false);
    const rows = useMemo(() => compareRows(left, right, lang), [left, right]);
    const both = Boolean(left && right);
    const differ = rows.filter((r) => !r.same).length;
    const shown = onlyDiff && both ? rows.filter((r) => !r.same) : rows;
    const summary = both
      ? labels.differ.replace('{n}', differ).replace('{total}', rows.length)
      : labels.choose;
    return h(
      React.Fragment,
      null,
      h(
        'div',
        { className: 'instrument-compare-pickers' },
        h(Picker, {
          side: 'left', title: labels.left, preset: ctx.config.left, value: left, onPick: setLeft,
        }),
        h(Picker, {
          side: 'right', title: labels.right, preset: ctx.config.right, value: right, onPick: setRight,
        }),
      ),
      h(
        'div',
        { className: 'instrument-compare-bar' },
        h('p', { className: 'instrument-compare-summary', 'aria-live': 'polite' }, summary),
        h(
          'label',
          { className: 'instrument-compare-filter' },
          h('input', {
            type: 'checkbox', checked: onlyDiff, onChange: (e) => setOnlyDiff(e.target.checked),
          }),
          ` ${labels.onlyDiff}`,
        ),
      ),
      h(
        'div',
        { className: 'instrument-compare-scroll', tabIndex: 0, 'aria-label': labels.caption },
        h(
          'table',
          null,
          h('caption', null, labels.caption),
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              h('th', { scope: 'col' }, labels.field),
              h('th', { scope: 'col' }, left?.name || labels.left),
              h('th', { scope: 'col' }, right?.name || labels.right),
            ),
          ),
          h(
            'tbody',
            null,
            shown.map((r) => h(
              'tr',
              { key: r.key, className: both && !r.same ? 'is-different' : undefined },
              h('th', { scope: 'row' }, r.label),
              h('td', null, r.a),
              h('td', null, r.b),
            )),
          ),
        ),
      ),
    );
  }

  ReactDOM.createRoot(block).render(h(App));
}
