/*
 * A layout table (order 143): rows that set a short label beside running text, e.g.
 * Unternehmensgeschichte's timeline (month | event), More Logins (service | links) or
 * Medienkontakte (company | contact). It is announced without table semantics; data tables keep
 * theirs (Stammdaten: key | short value; tables with a header row; three columns and more).
 * Unit tests: test/table-layout.test.mjs.
 */

const LABEL = 30; // the longest label, in characters
const TEXT = 60; // the running text beside it, on average

/**
 * true for a table whose rows (after one empty first row, as www's tables without a headline
 * have) are each a short label without a link beside running text
 * @param {{text: string, link?: boolean, media?: boolean}[][]} rows the cells of each row
 */
export function isLayoutTable(rows) {
  const list = rows || [];
  const blank = (r) => r.every((c) => !String(c.text || '').trim() && !c.media);
  const body = list[0] && blank(list[0]) ? list.slice(1) : list;
  if (!body.length) return false;
  const pairs = body.every((r) => r.length === 2 && String(r[0].text || '').trim().length <= LABEL && !r[0].link);
  const text = body.reduce((n, r) => n + String((r[1] && r[1].text) || '').trim().length, 0) / body.length;
  return pairs && text >= TEXT;
}

export default isLayoutTable;
