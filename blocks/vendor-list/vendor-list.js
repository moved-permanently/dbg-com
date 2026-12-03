import { countText } from '../../scripts/counts.js';
import { fetchApi } from '../../scripts/api.js';
import {
  renderError, renderSource, pageLang, el,
} from '../../scripts/market.js';
import {
  letterOf, filterVendors, pageOf, listState, listSearch, productGroups, detailHref, PER_PAGE,
} from './list.js';

/*
 * vendor-list (order 162): the market data vendor list from GET /api/vendors (Import Center
 * plans 367 and 250), as the public list of Market Data + Services: A to Z, a search, the Product
 * facet with a vendor count per product, 10/25/50/All per page and a detail page per vendor. A
 * vendor number without a name says why (the matcher of the Worker). The state stays in the
 * address. No authored rows. Pure parts: ./list.js.
 */
const L = {
  en: {
    search: 'Search vendors',
    product: 'Product',
    all: 'All products',
    per: 'Results per page',
    allPer: 'All',
    letters: 'Vendors A to Z',
    any: 'All',
    results: (n) => `${countText(n, 'en')} ${n === 1 ? 'vendor' : 'vendors'}`,
    page: (p, n) => `Page ${countText(p, 'en')} of ${countText(n, 'en')}`,
    pages: 'Pages',
    prev: 'Previous page',
    next: 'Next page',
    none: 'No vendor matches.',
    number: (id) => `Vendor no. ${id}`,
    products: (n) => `${countText(n, 'en')} products`,
  },
  de: {
    search: 'Vendoren suchen',
    product: 'Produkt',
    all: 'Alle Produkte',
    per: 'Ergebnisse pro Seite',
    allPer: 'Alle',
    letters: 'Vendoren A bis Z',
    any: 'Alle',
    results: (n) => `${countText(n, 'de')} ${n === 1 ? 'Vendor' : 'Vendoren'}`,
    page: (p, n) => `Seite ${countText(p, 'de')} von ${countText(n, 'de')}`,
    pages: 'Seiten',
    prev: 'Vorherige Seite',
    next: 'Nächste Seite',
    none: 'Kein Vendor gefunden.',
    number: (id) => `Vendor Nr. ${id}`,
    products: (n) => `${countText(n, 'de')} Produkte`,
  },
};
const REASON_DE = {
  ambiguous: 'Mehrere öffentliche Vendoren haben genau diese Produkte',
  shared: 'Mehrere Vendor-Nummern haben die Produkte desselben öffentlichen Vendors',
  none: 'Kein öffentlicher Vendor hat genau diese Produkte',
  'unknown-product': 'Die Produktdatei kennt ein Produkt dieses Vendors nicht',
};
const reasonText = (v, lang) => (lang === 'de' ? REASON_DE[v.match] || v.reason : v.reason);

export default async function decorate(block) {
  const lang = pageLang().startsWith('de') ? 'de' : 'en';
  const t = L[lang];
  const listPath = window.location.pathname;
  block.textContent = '';
  let state = listState(window.location.search);
  let data = null;

  const form = el('form', 'vendor-list-controls');
  form.setAttribute('role', 'search');
  form.addEventListener('submit', (e) => e.preventDefault());
  const field = (label, control) => {
    const wrap = el('label', 'vendor-list-field');
    wrap.append(el('span', 'vendor-list-label', label), control);
    return wrap;
  };
  const q = el('input');
  q.type = 'search';
  q.value = state.q;
  q.autocomplete = 'off';
  const product = el('select');
  const per = el('select');
  PER_PAGE.forEach((n) => per.append(new Option(n === 'all' ? t.allPer : String(n), String(n))));
  per.value = String(state.per);
  form.append(field(t.search, q), field(t.product, product), field(t.per, per));
  const letters = el('nav', 'vendor-list-letters');
  letters.setAttribute('aria-label', t.letters);
  const count = el('p', 'vendor-list-count');
  count.setAttribute('aria-live', 'polite');
  const list = el('ul', 'vendor-list-items');
  const pager = el('nav', 'vendor-list-pager');
  pager.setAttribute('aria-label', t.pages);
  block.append(form, letters, count, list, pager);

  const set = (change, focus = null) => {
    state = { ...state, ...change };
    window.history.replaceState(null, '', `${listPath}${listSearch(state)}${window.location.hash}`);
    // eslint-disable-next-line no-use-before-define
    render();
    focus?.focus();
  };

  function render() {
    if (!data) return;
    const found = filterVendors(data.vendors, state);
    const view = pageOf(found, state);
    count.textContent = `${t.results(found.length)}${view.pages > 1 ? ` – ${t.page(view.page, view.pages)}` : ''}`;
    letters.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.value === state.letter)));
    list.replaceChildren(...(view.items.length ? view.items.map((v) => {
      const li = el('li', `vendor-list-item${v.name ? '' : ' is-number'}`);
      const a = el('a', 'vendor-list-name', v.name || t.number(v.id));
      a.href = detailHref(listPath, v);
      li.append(a);
      const where = [v.city, v.country].filter(Boolean).join(', ');
      li.append(el('p', 'vendor-list-where', where || t.products(v.products.length)));
      if (!v.name) li.append(el('p', 'vendor-list-reason', reasonText(v, lang)));
      return li;
    }) : [el('li', 'vendor-list-empty', t.none)]));
    pager.replaceChildren();
    if (view.pages > 1) {
      const step = (to, label, text) => {
        const b = el('button', 'vendor-list-page', text);
        b.type = 'button';
        b.setAttribute('aria-label', label);
        b.disabled = to < 1 || to > view.pages;
        b.addEventListener('click', () => set({ page: to }, count));
        return b;
      };
      pager.append(step(view.page - 1, t.prev, '‹'), el('span', 'vendor-list-at', t.page(view.page, view.pages)), step(view.page + 1, t.next, '›'));
    }
  }

  q.addEventListener('input', () => set({ q: q.value.trim(), page: 1 }));
  product.addEventListener('change', () => set({ product: product.value ? Number(product.value) : null, page: 1 }));
  per.addEventListener('change', () => set({ per: per.value === 'all' ? 'all' : Number(per.value), page: 1 }));

  try {
    data = await fetchApi('/api/vendors');
  } catch (e) {
    renderError(block, e, lang);
    return;
  }
  product.append(new Option(t.all, ''));
  productGroups(data.products).forEach((g) => {
    const group = document.createElement('optgroup');
    group.label = g.family;
    g.products.forEach((p) => group.append(new Option(`${p.label} (${countText(p.count, lang)})`, String(p.id))));
    product.append(group);
  });
  product.value = state.product === null ? '' : String(state.product);
  const present = new Set(data.vendors.map(letterOf));
  ['', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'].forEach((letter) => {
    const b = el('button', 'vendor-list-letter', letter || t.any);
    b.type = 'button';
    b.value = letter;
    b.disabled = Boolean(letter) && !present.has(letter);
    b.addEventListener('click', () => set({ letter, page: 1 }));
    letters.append(b);
  });
  renderSource(block, data.meta, lang);
  render();
}
