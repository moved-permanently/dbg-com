import { countText } from '../../scripts/counts.js';
import { fetchApi } from '../../scripts/api.js';
import {
  renderError, renderSource, pageLang, el,
} from '../../scripts/market.js';

/*
 * suspension-list (order 162): the current suspensions of price determination from
 * GET /api/suspensions (Import Center plan 394): the latest day's rows, the public daily notice
 * (PDF, kept as it is) with its date, and the last notice pages. No authored rows.
 */
const L = {
  en: {
    caption: (d) => `Suspensions of price determination, ${d}`,
    head: ['No.', 'ISIN', 'Name', 'Market segment', 'Security type', 'Request type'],
    none: 'No suspension file has been imported yet.',
    pdf: (d) => `Daily notice Open Market (PDF${d ? `, ${d}` : ''})`,
    notices: 'Notices',
    notice: (d, n, r) => `${d}, no. ${n}: ${countText(r, 'en')} ${r === 1 ? 'security' : 'securities'}`,
  },
  de: {
    caption: (d) => `Aussetzung der Preisfeststellung, ${d}`,
    head: ['Nr.', 'ISIN', 'Name', 'Marktsegment', 'Wertpapierart', 'Antragstyp'],
    none: 'Noch keine Aussetzungsdatei importiert.',
    pdf: (d) => `Tägliche Bekanntmachung Freiverkehr (PDF${d ? `, ${d}` : ''})`,
    notices: 'Bekanntmachungen',
    notice: (d, n, r) => `${d}, Nr. ${n}: ${countText(r, 'de')} Wertpapier${r === 1 ? '' : 'e'}`,
  },
};
const dateText = (iso, lang) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin',
}) : '');

export default async function decorate(block) {
  const lang = pageLang().startsWith('de') ? 'de' : 'en';
  const t = L[lang];
  block.textContent = '';
  let data;
  try {
    data = await fetchApi('/api/suspensions');
  } catch (e) {
    renderError(block, e, lang);
    return;
  }
  if (data.pdf) {
    const p = el('p', 'suspension-list-pdf');
    const a = el('a', '', t.pdf(dateText(data.pdf.date, lang)));
    a.href = data.pdf.url;
    p.append(a);
    block.append(p);
  }
  if (!data.rows.length) block.append(el('p', 'suspension-list-empty', t.none));
  else {
    const wrap = el('div', 'suspension-list-table');
    const table = document.createElement('table');
    table.append(el('caption', '', t.caption(dateText(data.date, lang))));
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    t.head.forEach((h) => { const th = el('th', '', h); th.scope = 'col'; hr.append(th); });
    thead.append(hr);
    const tbody = document.createElement('tbody');
    data.rows.forEach((r) => {
      const tr = document.createElement('tr');
      [r.nr ?? '', r.isin, r.name, r.segment, r.type, r.request].forEach((c) => tr.append(el('td', '', String(c))));
      tbody.append(tr);
    });
    table.append(thead, tbody);
    wrap.append(table);
    block.append(wrap);
  }
  if (data.notices.length) {
    block.append(el('h2', '', t.notices));
    const ul = el('ul', 'suspension-list-notices');
    data.notices.forEach((n) => {
      const li = document.createElement('li');
      const a = el('a', '', t.notice(dateText(n.date, lang), n.seq, n.rows));
      a.href = n.url || n.path;
      li.append(a);
      ul.append(li);
    });
    block.append(ul);
  }
  renderSource(block, data.meta, lang);
}
