/* eslint-disable */
/* global WebImporter */
/*
 * financial-calendar: the www calendar app ([data-module=app02-calendar-app]); its events are JSON in
 * the page, which the import script's preprocess copies to data-dbg-calendar (scripts are removed
 * before transform) -> one row per event, newest first: start | end | title | event page link and
 * download list | calendar file lines (title, description).
 */
import { calendarRows } from '../lib/calendar.js';

export function calendarBlock(element, document) {
  let data = {};
  try { data = JSON.parse(element.getAttribute('data-dbg-calendar') || '{}'); } catch (e) { /* none */ }
  const more = data.i18n?.['cta.more.information.label'] || 'Weitere Informationen';
  const rows = calendarRows(data.calendarData?.events, more).map((r) => {
    const links = document.createElement('div');
    if (r.more) {
      const p = document.createElement('p'); const a = document.createElement('a');
      a.href = r.more.href; a.textContent = r.more.label; p.append(a); links.append(p);
    }
    if (r.downloads.length) {
      const ul = document.createElement('ul');
      r.downloads.forEach((d) => { const li = document.createElement('li'); const a = document.createElement('a'); a.href = d.href; a.textContent = d.title; li.append(a); ul.append(li); });
      links.append(ul);
    }
    const ics = document.createElement('div');
    r.ics.forEach((line) => { const p = document.createElement('p'); p.textContent = line; ics.append(p); });
    return [r.start, r.end, r.title, links, ics];
  });
  return WebImporter.Blocks.createBlock(document, { name: 'financial-calendar', cells: rows });
}

export default function parse(element, { document }) {
  element.replaceWith(calendarBlock(element, document));
}
