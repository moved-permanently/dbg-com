/**
 * The pure part of tools/load/instrument-updates.mjs (order 60): which rows may be updated, the
 * changes, the CSV and the figures. Unit tests: test/load-updates.test.mjs.
 */

const COLUMNS = ['isin', 'wkn', 'name', 'type', 'issuer', 'underlying', 'currency', 'venue', 'maturity', 'strike'];

/**
 * the rows of search answers that may be updated: test data only (testData true and an ISIN with
 * the QZ prefix no real ISIN has), with a strike, each ISIN once; a real row never passes
 */
export function testRows(items) {
  const seen = new Set();
  return (items || []).filter((i) => {
    const ok = i && i.testData === true && /^QZ/.test(i.isin || '')
      && Number.isFinite(i.strike) && !seen.has(i.isin);
    if (ok) seen.add(i.isin);
    return ok;
  });
}

const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** a YYYY-MM-DD date `months` later; a day past the new month's end becomes its last day */
function addMonths(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const total = (m - 1) + months;
  const year = y + Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return iso(year, month, Math.min(d, last));
}

/**
 * the row after update round `round` (1, 2, …): the strike +0.25 % per round (as a knock-out's
 * barrier is adjusted), and for every tenth row (`index` 0, 10, …) the maturity three months later
 */
export function updated(row, round, index) {
  const next = { ...row, strike: Math.round(row.strike * (1 + 0.0025 * round) * 100) / 100 };
  if (index % 10 === 0 && row.maturity) next.maturity = addMonths(row.maturity, 3);
  return next;
}

const cell = (v) => {
  if (v === null || v === undefined) return '';
  const text = String(v);
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** the instrument CSV of `rows`, as POST /api/import/instruments takes it */
export const updateCsv = (rows) => {
  const lines = rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(','));
  return `${COLUMNS.join(',')}\n${lines.join('\n')}\n`;
};

/** the same CSV with a wrong check digit on data line `index` (0 = the first row) */
export function withBadCheckDigit(text, index) {
  const lines = text.split('\n');
  const [isin, ...rest] = lines[index + 1].split(',');
  lines[index + 1] = [`${isin.slice(0, 11)}${(Number(isin[11]) + 1) % 10}`, ...rest].join(',');
  return lines.join('\n');
}

/** median, max, min and total of a list of times (ms) */
export function stats(list) {
  const sorted = [...list].sort((a, b) => a - b);
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  let median = null;
  if (n) median = n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    n,
    median,
    max: n ? sorted[n - 1] : null,
    min: n ? sorted[0] : null,
    total: sorted.reduce((a, b) => a + b, 0),
  };
}
