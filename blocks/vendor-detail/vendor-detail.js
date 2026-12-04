import { fetchApi } from '../../scripts/api.js';
import {
  renderError, renderSource, pageLang, el,
} from '../../scripts/market.js';

/*
 * vendor-detail (order 162): one vendor of the market data vendor list (GET /api/vendors/{id}),
 * as a vendor page of Market Data + Services shows it: the name as the page heading, street,
 * city and country, and the vendor's products by family. The vendor comes from the address
 * (?vendor=<slug or number>, the links of the vendor-list block). A number without a name says
 * why; a matched vendor links its public page. Order 198: a vendor named from the vendor
 * master (plan 187) also shows its website, phone and fax when the master gives them. No
 * authored rows.
 */
const L = {
  en: {
    street: 'Street', city: 'City', country: 'Country', website: 'Website', phone: 'Phone', fax: 'Fax', products: 'Vendor products', number: (id) => `Vendor no. ${id}`, back: 'Back to the vendor list', public: 'The vendor on the public vendor list of Market Data + Services', missing: 'No vendor given.',
  },
  de: {
    street: 'Straße', city: 'Ort', country: 'Land', website: 'Website', phone: 'Telefon', fax: 'Fax', products: 'Produkte des Vendors', number: (id) => `Vendor Nr. ${id}`, back: 'Zurück zur Vendor-Liste', public: 'Der Vendor in der öffentlichen Vendor-Liste von Market Data + Services', missing: 'Kein Vendor angegeben.',
  },
};

export default async function decorate(block) {
  const lang = pageLang().startsWith('de') ? 'de' : 'en';
  const t = L[lang];
  block.textContent = '';
  const listPath = window.location.pathname.replace(/\/vendor\/?$/, '');
  const id = new URLSearchParams(window.location.search).get('vendor') || '';
  const heading = document.querySelector('main h1');
  if (!/^[a-z0-9-]{1,90}$/.test(id)) {
    renderError(block, new Error(t.missing), lang);
    return;
  }
  let v;
  try {
    v = await fetchApi(`/api/vendors/${encodeURIComponent(id)}`);
  } catch (e) {
    renderError(block, e, lang);
    return;
  }
  const title = v.name || t.number(v.id);
  if (heading) heading.textContent = title;
  else block.append(el('h1', '', title));
  document.title = `${title} | ${document.title.split(' | ').pop()}`;
  const rows = [[t.street, v.street], [t.city, v.city], [t.country, v.country],
    [t.website, v.url], [t.phone, v.phone], [t.fax, v.fax]].filter(([, x]) => x);
  if (rows.length) {
    const dl = el('dl', 'vendor-detail-info');
    rows.forEach(([k, x]) => {
      const dd = el('dd', '', x);
      // the master's website as a link, when it is a web address
      if (k === t.website && /^https?:\/\//i.test(x)) {
        dd.textContent = '';
        const a = el('a', '', x);
        a.href = x;
        dd.append(a);
      }
      dl.append(el('dt', '', k), dd);
    });
    block.append(dl);
  }
  if (!v.name && v.reason) block.append(el('p', 'vendor-detail-reason', v.reason));
  block.append(el('h2', '', t.products));
  const families = new Map();
  v.products.forEach((p) => {
    const key = p.family || p.name || String(p.id);
    if (!families.has(key)) families.set(key, []);
    families.get(key).push(p);
  });
  const ul = el('ul', 'vendor-detail-products');
  families.forEach((items, family) => {
    const li = el('li', '', family);
    if (items.some((p) => p.access)) li.append(el('span', 'vendor-detail-access', ` – ${items.map((p) => p.access).filter(Boolean).join(', ')}`));
    ul.append(li);
  });
  block.append(ul);
  const links = el('p', 'vendor-detail-links');
  const back = el('a', '', t.back);
  back.href = listPath;
  links.append(back);
  if (v.source) {
    const pub = el('a', '', t.public);
    pub.href = v.source;
    links.append(document.createTextNode(' · '), pub);
  }
  block.append(links);
  renderSource(block, v.meta, lang);
}
