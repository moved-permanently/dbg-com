/**
 * variant event (order 146): the kind of a line in www's event box (xetra-event-info), for its
 * icon: a date (calendar), a time (clock), else the place (location); '' for an empty line.
 * @param {string} line the line's text
 * @returns {'date'|'time'|'place'|''}
 */
const MONTH = '(Jan|Feb|Mär|Mar|Apr|Mai|May|Jun|Jul|Aug|Sep|Okt|Oct|Nov|Dez|Dec)[a-zä]*\\.?';
const DATE = new RegExp(`^(\\d{1,2}\\.\\s?${MONTH}\\s\\d{4}|\\d{1,2}\\s${MONTH}\\s\\d{4}|${MONTH}\\s\\d{1,2},\\s\\d{4}|\\d{1,2}\\.\\d{1,2}\\.\\d{4})$`, 'i');
const TIME = /^\d{1,2}[:.]\d{2}\b/;

export function eventLine(line) {
  const t = String(line || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (DATE.test(t)) return 'date';
  if (TIME.test(t)) return 'time';
  return 'place';
}

export default eventLine;
