/*
 * vendor-list core, no DOM (order 162): the public vendor list of Market Data + Services as a
 * list over GET /api/vendors: A to Z, a search, the Product facet by family with its vendor
 * counts, 10/25/50/All per page, the state in the address. Tests: test/vendor-list.test.mjs.
 */

export const PER_PAGE = [10, 25, 50, 'all'];
const LETTERS = /^[A-Z#]$/;

const fold = (s) => String(s ?? '').toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe')
  .replace(/ü/g, 'ue')
  .replace(/ß/g, 'ss')
  .normalize('NFKD')
  .replace(/[̀-ͯ]/g, '');

/** A to Z by the name's first letter (Ä is A); a digit, another sign or no name is # */
export function letterOf(vendor) {
  const first = String(vendor?.name ?? '').trim().normalize('NFKD').charAt(0)
    .toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}

/** the vendors for a letter, a search and a product, in the list's order */
export function filterVendors(vendors, { q = '', letter = '', product = null } = {}) {
  const terms = fold(q).split(/\s+/).filter(Boolean);
  return (vendors || []).filter((v) => {
    if (letter && letterOf(v) !== letter) return false;
    const wanted = product !== null && product !== undefined;
    if (wanted && !(v.products || []).includes(product)) return false;
    if (!terms.length) return true;
    const text = fold([v.name, v.id, v.city, v.country, v.street].filter(Boolean).join(' '));
    return terms.every((t) => text.includes(t));
  });
}

/** one page: { items, page, pages }; per is 10, 25, 50 or 'all' */
export function pageOf(list, { page = 1, per = 10 } = {}) {
  if (per === 'all') return { items: list, page: 1, pages: 1 };
  const pages = Math.max(1, Math.ceil(list.length / per));
  const at = Math.min(Math.max(1, page), pages);
  return { items: list.slice((at - 1) * per, at * per), page: at, pages };
}

/** the list's state from the address */
export function listState(search) {
  const p = new URLSearchParams(search || '');
  const letter = p.get('letter') || '';
  const perText = p.get('per');
  let per = 10;
  if (perText === 'all') per = 'all';
  else if (PER_PAGE.includes(Number(perText))) per = Number(perText);
  const page = Number(p.get('page'));
  const product = /^\d{1,12}$/.test(p.get('product') || '') ? Number(p.get('product')) : null;
  return {
    q: (p.get('q') || '').trim(),
    letter: LETTERS.test(letter) ? letter : '',
    product,
    per,
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** the address's search part for a state; defaults are left out */
export function listSearch(state) {
  const p = new URLSearchParams();
  if (state.q) p.set('q', state.q);
  if (state.letter) p.set('letter', state.letter);
  if (state.product !== null && state.product !== undefined) p.set('product', String(state.product));
  if (state.per !== 10) p.set('per', String(state.per));
  if (state.page > 1) p.set('page', String(state.page));
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** the Product facet: families in the list's order, each product as its access with the count */
export function productGroups(products) {
  const groups = [];
  const at = new Map();
  (products || []).forEach((p) => {
    if (!at.has(p.family)) {
      at.set(p.family, { family: p.family, products: [] });
      groups.push(at.get(p.family));
    }
    at.get(p.family).products.push({ id: p.id, label: p.access || p.name, count: p.vendors });
  });
  return groups;
}

/** the detail page of a vendor: <list>/vendor?vendor=<slug> */
export function detailHref(listPath, vendor) {
  return `${String(listPath).replace(/\/+$/, '')}/vendor?vendor=${encodeURIComponent(vendor.slug)}`;
}
