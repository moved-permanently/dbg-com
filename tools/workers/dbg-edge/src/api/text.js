/** Small text helpers for reading server-rendered HTML in the Worker (no DOM there). */
const NAMED = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  times: '×',
  ndash: '–',
  mdash: '—',
  euro: '€',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  eacute: 'é',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
};

export function decode(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => (name in NAMED ? NAMED[name] : m));
}

/** Text of an HTML fragment: tags out, entities decoded, white space collapsed. */
export const textOf = (html) => decode(String(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

// German month names as www.eurex.com writes them ("01. Dez. 2026", "1. März 2026"), by their
// first three letters (order 147)
const DE_MONTHS = {
  jan: 1,
  feb: 2,
  mär: 3,
  mae: 3,
  apr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  okt: 10,
  nov: 11,
  dez: 12,
};

/** "Nov 30, 2026", "30.11.2026" or "30. Nov. 2026" -> "2026-11-30" (null when none of them). */
export function isoDate(value) {
  const s = String(value).trim();
  const pad = (n) => String(n).padStart(2, '0');
  let m = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`;
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = /^(\d{1,2})\.\s*([A-Za-zÄäÖöÜü]{3})[A-Za-zäöü]*\.?\s+(\d{4})$/.exec(s);
  const month = m && DE_MONTHS[m[2].toLowerCase()];
  if (month) return `${m[3]}-${pad(month)}-${pad(m[1])}`;
  return null;
}
