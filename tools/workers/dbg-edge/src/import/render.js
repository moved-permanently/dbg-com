/**
 * Feed items to Edge Delivery markup (sections, blocks as nested divs, a metadata block), the
 * format a BYOM content source hands to the admin service. Pages go under /dbg-de/feeds/ and say
 * plainly that they come from a demo feed.
 */
import { ApiError } from '../api/http.js';

export const FEED_PREFIX = '/dbg-de/feeds/';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const bad = (message) => new ApiError(400, 'bad-feed', message);

/** URL-safe name: lower case, German umlauts spelled out, dashes, at most 60 characters. */
export function slug(text) {
  return String(text).toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

const block = (name, rows) => `<div class="${name}">${rows.map((cells) => `<div>${cells.map((c) => `<div>${c}</div>`).join('')}</div>`).join('')}</div>`;

function metadata(title, description) {
  return block('metadata', [
    ['<p>Title</p>', `<p>${esc(title)}</p>`],
    ['<p>Description</p>', `<p>${esc(description)}</p>`],
    ['<p>Robots</p>', '<p>noindex, nofollow</p>'],
  ]);
}

function document(title, sections) {
  return `<!DOCTYPE html>
<html><head><title>${esc(title)}</title></head><body><header></header><main>
${sections.map((s) => `<div>${s}</div>`).join('\n')}
</main><footer></footer></body></html>`;
}

const crumbs = block('breadcrumb', [['<ul><li><a href="/dbg-de">Deutsche Börse Group</a></li><li><a href="/dbg-de/media">Media</a></li></ul>']]);

function berlin(date, withTime) {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date).replace(',', ', ');
}

const demoNote = (what) => block('info-box', [[`<p><strong>Demo:</strong> ${what} wurde automatisch aus einem Demo-Feed erzeugt, ohne Redaktion. Die Angaben sind erfunden.</p>`]]);

/** An issuer announcement (ad-hoc or press release) from an EQS-style feed item. */
export function eqsPage(item, now = new Date()) {
  if (!item || typeof item.headline !== 'string' || !item.headline.trim()) throw bad('headline missing');
  const paragraphs = Array.isArray(item.paragraphs) ? item.paragraphs.filter((p) => typeof p === 'string') : [];
  const date = new Date(item.date || now);
  if (Number.isNaN(date.getTime())) throw bad('date is not a date');
  const stamp = date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const kind = item.type === 'ad-hoc' ? 'Ad-hoc-Mitteilung' : 'Pressemitteilung';
  const title = item.headline.trim();
  const facts = [['Emittent', item.issuer], ['ISIN', item.isin], ['WKN', item.wkn]]
    .filter(([, v]) => v)
    .map(([k, v]) => [esc(k), esc(v)]);
  const body = [
    `<h1>${esc(title)}</h1>`,
    block('topline', [[`<p>Erschienen am: ${berlin(date, true)} Uhr</p><p>${kind}${item.issuer ? ` · ${esc(item.issuer)}` : ''}</p>`]]),
    demoNote(`Diese ${kind}`),
    ...paragraphs.map((p) => `<p>${esc(p)}</p>`),
    ...(facts.length ? ['<h2>Emittent</h2>', block('table', facts)] : []),
    metadata(title, paragraphs[0] ? paragraphs[0].slice(0, 160) : title),
  ];
  return {
    path: `${FEED_PREFIX}eqs/${stamp}-${slug(title)}`,
    title,
    html: document(title, [crumbs, body.join('\n')]),
  };
}

/** One CSV line into trimmed cells (double quotes, "" inside quotes). */
export function splitLine(line) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted && ch === '"' && line[i + 1] === '"') {
      cell += '"';
      i += 1;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell.trim());
  return cells;
}

/** CSV with the columns section,label,current,previous (quotes allowed, 1,234.5 style numbers). */
export function parseCsv(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  const head = splitLine(lines[0] || '').map((h) => h.toLowerCase());
  const want = ['section', 'label', 'current', 'previous'];
  if (!want.every((w) => head.includes(w))) throw bad(`CSV needs the columns ${want.join(',')}`);
  const rows = lines.slice(1).map((line, i) => {
    const cells = splitLine(line);
    const get = (name) => cells[head.indexOf(name)] ?? '';
    const num = (name) => {
      const value = Number(get(name).replace(/,/g, ''));
      if (get(name) === '' || Number.isNaN(value)) throw bad(`line ${i + 2}: ${name} is not a number`);
      return value;
    };
    return {
      section: get('section'), label: get('label'), current: num('current'), previous: num('previous'),
    };
  });
  if (!rows.length) throw bad('CSV has no rows');
  return rows;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const number = (n) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const change = (row) => (row.previous ? row.current / row.previous - 1 : 0);
const percent = (c) => {
  const p = Math.round(c * 100);
  return `${{ 1: '+', '-1': '−', 0: '±' }[Math.sign(p)]}${Math.abs(p)}%`;
};

/** Monthly figures (StatistiX-style): the three largest rises as highlights, then a table. */
export function figuresPage(rows, month, now = new Date()) {
  const m = MONTH.exec(month || '');
  if (!m) throw bad('month must be YYYY-MM');
  if (!rows.length) throw bad('no figures');
  const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15)));
  const name = (year) => `${monthName} ${year}`;
  const current = name(m[1]);
  const previous = name(Number(m[1]) - 1);
  const title = `Eurex-Monatszahlen ${current} (Demo)`;
  const top = [...rows].sort((a, b) => change(b) - change(a)).slice(0, 3);
  const table = [['', esc(current), esc(previous), 'Veränderung']];
  let section = null;
  rows.forEach((r) => {
    if (r.section !== section) {
      section = r.section;
      table.push([`<strong>${esc(section)}</strong>`, '', '', '']);
    }
    table.push([esc(r.label), number(r.current), number(r.previous), percent(change(r))]);
  });
  const body = [
    `<h1>${esc(title)}</h1>`,
    block('topline', [[`<p>Erschienen am: ${berlin(now)}</p><p>Eurex</p>`]]),
    block('text-highlight', [[`<ul>${top.map((r) => `<li>${esc(r.label)}: ${percent(change(r))} auf ${number(r.current)} (Vorjahresmonat ${number(r.previous)})</li>`).join('')}</ul>`]]),
    demoNote('Diese Seite'),
    `<h2>Geschäftsentwicklung ${esc(current)}</h2>`,
    block('table', table),
    metadata(title, `Monatszahlen ${current}: ${top.map((r) => `${r.label} ${percent(change(r))}`).join(', ')}.`),
  ];
  return {
    path: `${FEED_PREFIX}figures/${month}`,
    title,
    html: document(title, [crumbs, body.join('\n')]),
  };
}
