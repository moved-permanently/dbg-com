/**
 * financial-calendar — interactive financial calendar (source app02-calendar-app).
 *
 * Authoring: one row per event, cells in this order (empty cells allowed):
 *   1 start  `dd.MM.yyyy` or `dd.MM.yyyy HH:mm` (Frankfurt local time)
 *   2 end    same format; empty = same as start
 *   3 title  the event description
 *   4 links  a paragraph link (text "Weitere Informationen") to the event page and/or
 *            a list of PDF download links (link text = document title)
 *   5 ics    optional: first paragraph = calendar-file title, second = its description
 * Initial state (as the source app): year view of the current year from 769px,
 * month view of the current month below; today is outlined, days with events boxed,
 * days with an event page highlighted.
 */

const I18N = {
  month: 'Monat',
  quarter: 'Quartal',
  year: 'Jahr',
  events: 'Veranstaltungen',
  date: 'Datum',
  title: 'Titel',
  saveTheDate: 'Save the date',
  download: 'PDF Download',
};
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August',
  'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct',
  'Nov', 'Dec'];
const WEEKDAYS = [['Mo', 'Montag'], ['Di', 'Dienstag'], ['Mi', 'Mittwoch'], ['Do', 'Donnerstag'],
  ['Fr', 'Freitag'], ['Sa', 'Samstag'], ['So', 'Sonntag']];
const DESKTOP = '(width >= 769px)';
const ICON_CAL = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" '
  + 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
  + 'stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2" '
  + 'ry="2"></rect><line x1="16" x2="16" y1="2" y2="6"></line><line x1="8" x2="8" y1="2" y2="6">'
  + '</line><line x1="3" x2="21" y1="10" y2="10"></line></svg>';

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const icon = (name) => el('i', `icon icon-${name}`);
const dayKey = (d) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function parseDate(text) {
  const m = (text || '').trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  const [, d, mo, y, h, mi] = m;
  return new Date(+y, +mo - 1, +d, h ? +h : 0, mi ? +mi : 0);
}

function readEvents(block) {
  const events = [];
  [...block.children].forEach((row) => {
    const cells = [...row.children];
    const start = parseDate(cells[0]?.textContent);
    const title = cells[2]?.textContent.trim();
    if (!start || !title) return;
    const end = parseDate(cells[1]?.textContent) || start;
    const links = cells[3];
    const more = links ? [...links.querySelectorAll('a[href]')]
      .find((a) => !a.closest('li')) : null;
    const downloads = links ? [...links.querySelectorAll('li a[href]')]
      .map((a) => ({ href: a.href, title: a.textContent.trim() })) : [];
    const icsCell = cells[4];
    let ics = icsCell ? [...icsCell.querySelectorAll('p')].map((p) => p.textContent.trim()) : [];
    if (icsCell && !ics.length && icsCell.textContent.trim()) ics = [icsCell.textContent.trim()];
    events.push({
      start,
      end: end < start ? start : end,
      title,
      more: more ? more.href : null,
      downloads,
      icsTitle: ics[0] || title,
      icsDescription: ics[1] || '',
    });
  });
  events.sort((a, b) => b.start - a.start);
  return events;
}

function formatLabel(ev) {
  const f = (d) => `${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  return dayKey(ev.start) === dayKey(ev.end) ? f(ev.start) : `${f(ev.start)} - ${f(ev.end)}`;
}

function icsUrl(ev) {
  const p = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
  const escIcs = (s) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Deutsche Boerse Group//Finanzkalender//DE',
    'BEGIN:VEVENT', `UID:${stamp(ev.start)}-${encodeURIComponent(ev.title).slice(0, 40)}@deutsche-boerse.com`,
    `DTSTAMP:${stamp(new Date())}`, `DTSTART;TZID=Europe/Berlin:${stamp(ev.start)}`,
    `DTEND;TZID=Europe/Berlin:${stamp(ev.end)}`, `SUMMARY:${escIcs(ev.icsTitle)}`];
  if (ev.icsDescription) lines.push(`DESCRIPTION:${escIcs(ev.icsDescription)}`);
  if (ev.more) lines.push(`URL:${ev.more}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
}

function periodOf(state) {
  const { view, year, month } = state;
  if (view === 'month') return [new Date(year, month, 1), new Date(year, month + 1, 1)];
  if (view === 'quarter') {
    const q = Math.floor(month / 3) * 3;
    return [new Date(year, q, 1), new Date(year, q + 3, 1)];
  }
  return [new Date(year, 0, 1), new Date(year + 1, 0, 1)];
}

function renderMonth(year, month, dayInfo, today) {
  const cal = el('div', 'fc-cal');
  cal.innerHTML = `<h2>${MONTHS[month]} <span>${year}</span></h2>`;
  const box = el('div', 'fc-month');
  const head = el('div', 'fc-weekdays');
  WEEKDAYS.forEach(([s, l], i) => {
    const w = el('div', `fc-weekday${i > 4 ? ' fc-weekend' : ''}`);
    const abbr = el('abbr', '', s);
    abbr.setAttribute('aria-label', l);
    abbr.title = l;
    w.append(abbr);
    head.append(w);
  });
  const days = el('div', 'fc-days');
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(year, month, 1 - offset + i);
    const info = dayInfo.get(dayKey(d));
    const cls = ['fc-day'];
    if (d.getMonth() !== month) cls.push('fc-neighbor');
    if (d < today) cls.push('fc-past');
    if (dayKey(d) === dayKey(today)) cls.push('fc-now');
    if ((i % 7) > 4) cls.push('fc-weekend');
    if (info) cls.push('fc-event-day');
    if (info?.important) cls.push('fc-important');
    const b = el('button', cls.join(' '));
    b.type = 'button';
    const abbr = el('abbr', '', `<span>${d.getDate()}</span>`);
    abbr.setAttribute('aria-label', `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`);
    b.append(abbr);
    if (info) b.title = info.titles.join('\n');
    days.append(b);
  }
  box.append(head, days);
  cal.append(box);
  return cal;
}

function renderEvent(ev, blobs) {
  const item = el('div', 'fc-event');
  const h3 = el('h3', 'fc-event-date');
  h3.textContent = formatLabel(ev);
  const p = el('p', 'fc-event-title');
  p.textContent = ev.title;
  const media = el('div', 'fc-event-media');
  if (ev.more) {
    const more = el('div', 'fc-more');
    const a = el('a');
    a.href = ev.more;
    a.target = '_blank';
    a.title = 'Weitere Informationen';
    a.textContent = 'Weitere Informationen';
    more.append(a);
    media.append(more);
  }
  const ics = el('div', 'fc-ics');
  const ia = el('a');
  const url = icsUrl(ev);
  blobs.push(url);
  ia.href = url;
  ia.download = `${ev.icsTitle}.ics`;
  ia.title = I18N.saveTheDate;
  ia.append(icon('dbg-icon-date'), I18N.saveTheDate);
  ics.append(ia);
  media.append(ics);
  const dl = el('div', 'fc-downloads');
  if (ev.downloads.length === 1) {
    const a = el('a');
    a.href = ev.downloads[0].href;
    a.title = I18N.download;
    a.setAttribute('download', '');
    a.append(icon('download'), I18N.download);
    dl.append(a);
  } else if (ev.downloads.length > 1) {
    const pop = el('div', 'fc-popover');
    const toggle = el('button', 'fc-popover-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.append(icon('download'), I18N.download, icon('chevron-down'));
    const list = el('ul', 'fc-popover-list');
    list.hidden = true;
    ev.downloads.forEach((d) => {
      const li = el('li');
      const a = el('a', 'fc-popover-link');
      a.href = d.href;
      a.target = '_blank';
      a.textContent = d.title;
      li.append(a);
      list.append(li);
    });
    toggle.addEventListener('click', () => {
      list.hidden = !list.hidden;
      toggle.setAttribute('aria-expanded', String(!list.hidden));
    });
    pop.append(toggle, list);
    dl.append(pop);
  }
  media.append(dl);
  item.append(el('div', 'fc-event-header'), p, media);
  item.firstChild.append(h3);
  return item;
}

export default function decorate(block) {
  const events = readEvents(block);
  const now = new Date();
  const today = midnight(now);
  const mq = window.matchMedia(DESKTOP);
  const state = {
    view: mq.matches ? 'year' : 'month',
    year: now.getFullYear(),
    month: now.getMonth(),
    list: false,
  };
  let blobs = [];

  block.textContent = '';
  const inner = el('div', 'fc-inner');
  const tabs = el('div', 'fc-tabs');
  const header = el('div', 'fc-header');
  const content = el('div', 'fc-content');
  inner.append(tabs, header, content);
  block.append(inner);

  // desktop: view tabs
  ['month', 'quarter', 'year'].forEach((v) => {
    const t = el('button', 'fc-tab');
    t.type = 'button';
    t.dataset.view = v;
    t.textContent = I18N[v];
    tabs.append(t);
  });

  // desktop: period slider + list/grid tools
  const slider = el('div', 'fc-slider');
  const prev = el('button', 'fc-slider-button fc-prev');
  prev.type = 'button';
  prev.setAttribute('aria-label', 'Zurück');
  prev.append(icon('arrow-prev'));
  const next = el('button', 'fc-slider-button fc-next');
  next.type = 'button';
  next.setAttribute('aria-label', 'Weiter');
  next.append(icon('arrow-next'));
  const items = el('div', 'fc-slider-items');
  const current = el('button', 'fc-slider-item active');
  current.type = 'button';
  items.append(current);
  slider.append(prev, items, next);

  // mobile: month picker
  const picker = el('div', 'fc-month-select');
  const pickerButton = el('button', 'fc-month-input');
  pickerButton.type = 'button';
  const pickerInput = el('input', 'fc-month-native');
  pickerInput.type = 'month';
  pickerInput.tabIndex = -1;
  pickerInput.setAttribute('aria-hidden', 'true');
  picker.append(pickerButton, pickerInput);

  const tools = el('div', 'fc-tools');
  const listBtn = el('button', 'fc-tool fc-tool-list');
  listBtn.type = 'button';
  listBtn.setAttribute('aria-label', 'Liste');
  listBtn.append(icon('burger-menue'));
  const gridBtn = el('button', 'fc-tool fc-tool-grid');
  gridBtn.type = 'button';
  gridBtn.setAttribute('aria-label', 'Kalender');
  gridBtn.append(icon('dbg-icon-calendar'));
  tools.append(listBtn, gridBtn);
  header.append(slider, picker, tools);

  const render = () => {
    blobs.forEach((u) => URL.revokeObjectURL(u));
    blobs = [];
    const [from, to] = periodOf(state);
    const inPeriod = events.filter((ev) => ev.start < to && midnight(ev.end) >= from);

    // per-day markers (all events, so neighbouring-month days are marked too)
    const dayInfo = new Map();
    events.forEach((ev) => {
      const nextDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      for (let d = midnight(ev.start); d <= ev.end; d = nextDay(d)) {
        const k = dayKey(d);
        const info = dayInfo.get(k) || { important: false, titles: [] };
        info.important = info.important || !!ev.more;
        info.titles.push(ev.title);
        dayInfo.set(k, info);
      }
    });

    block.dataset.view = state.view;
    block.classList.toggle('fc-list-only', state.list);
    tabs.querySelectorAll('.fc-tab').forEach((t) => t.classList.toggle('active', t.dataset.view === state.view));
    listBtn.classList.toggle('active', state.list);
    gridBtn.classList.toggle('active', !state.list);
    if (state.view === 'year') current.textContent = state.year;
    else if (state.view === 'quarter') current.textContent = `Q${Math.floor(state.month / 3) + 1} ${state.year}`;
    else current.textContent = `${MONTHS[state.month]} ${state.year}`;
    pickerButton.innerHTML = `${MONTHS[state.month]} ${state.year}${ICON_CAL}`;
    pickerInput.value = `${state.year}-${String(state.month + 1).padStart(2, '0')}`;

    const grid = el('div', `fc-grid ${state.view}`);
    let months = [state.month];
    if (state.view === 'year') months = [...Array(12).keys()];
    if (state.view === 'quarter') months = [0, 1, 2].map((i) => Math.floor(state.month / 3) * 3 + i);
    months.forEach((m) => grid.append(renderMonth(state.year, m, dayInfo, today)));

    const list = el('div', `fc-events ${state.view}`);
    const head = el('div', 'fc-events-headline', `<h2> ${I18N.events}</h2>`);
    const colHead = el('div', 'fc-events-header', `<span>${I18N.date}</span><span>${I18N.title}</span>`);
    const scroll = el('div', 'fc-events-list');
    inPeriod.forEach((ev) => scroll.append(renderEvent(ev, blobs)));
    list.append(head, colHead, scroll);

    content.className = `fc-content ${state.view}`;
    content.replaceChildren(grid, list);
  };

  tabs.addEventListener('click', (e) => {
    const t = e.target.closest('.fc-tab');
    if (!t) return;
    state.view = t.dataset.view;
    render();
  });
  const step = (dir) => {
    if (state.view === 'year') state.year += dir;
    else {
      const months = state.view === 'quarter' ? 3 : 1;
      const d = new Date(state.year, state.month + dir * months, 1);
      state.year = d.getFullYear();
      state.month = d.getMonth();
    }
    render();
  };
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  listBtn.addEventListener('click', () => { state.list = true; render(); });
  gridBtn.addEventListener('click', () => { state.list = false; render(); });
  pickerButton.addEventListener('click', () => {
    if (pickerInput.showPicker) {
      try { pickerInput.showPicker(); return; } catch (e) { /* fall through */ }
    }
    pickerInput.focus();
  });
  pickerInput.addEventListener('change', () => {
    const [y, m] = pickerInput.value.split('-').map(Number);
    if (!y || !m) return;
    state.year = y;
    state.month = m - 1;
    render();
  });
  mq.addEventListener('change', () => {
    state.view = mq.matches ? 'year' : 'month';
    render();
  });

  render();
}
