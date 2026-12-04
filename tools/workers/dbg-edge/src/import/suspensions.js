/**
 * Suspensions of price determination (order 162). Plan 394 reads DBG's file
 * <time>_394_Web_Sus_Announcement_<yymmdd>_<n>.xls (old Excel; sheet "Meta data": Nr., ISIN,
 * Name, Marktsegment, Wertpapierart, Antragstyp; names padded with spaces). Every ISIN's check
 * digit is checked as for instruments: one bad row refuses the file and nothing is written. Each
 * file becomes a notice page "Aussetzung der Preisfeststellung" under /dbg-de/feeds/aussetzung/
 * (served by the site's overlay, published by the import), and the current suspensions are the
 * rows of the latest day's files. Pure functions; the store and the pages' publishing are in
 * suspension-store.js. Tests: test/dbg-edge-suspensions.test.mjs.
 */
import { ApiError } from '../api/errors.js';
import { validIsin } from './instruments.js';
import { fileNameParts } from './file-name.js';

const refuse = (message) => new ApiError(400, 'refused', message);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));
const t = (v) => String(v ?? '').trim();

/** mapped rows (nr, isin, name, segment, type, request) -> checked rows; one bad row refuses */
export function suspensionRows(rows) {
  if (!rows?.length) throw refuse('the file has no rows in its sheet');
  return rows.map((r, i) => {
    const at = `row ${i + 2}`;
    const isin = t(r.isin);
    if (!validIsin(isin)) throw refuse(`${at}: ${isin} is no valid ISIN (format or check digit)`);
    const name = t(r.name);
    if (!name) throw refuse(`${at}: Name is empty`);
    const nr = /^\d+(\.0+)?$/.test(t(r.nr)) ? Number(t(r.nr)) : null;
    return {
      nr, isin, name, segment: t(r.segment), type: t(r.type), request: t(r.request),
    };
  });
}

/** { date, seq, time } from the file name; a file without _<yymmdd>_<n> is refused */
export function suspensionFile(fileName) {
  const parts = fileNameParts(fileName);
  if (!parts?.date) throw refuse(`${fileName}: the file name needs _<yymmdd>_<n> (as 193730_394_Web_Sus_Announcement_261202_3.xls)`);
  return { date: parts.date, seq: parts.seq, time: parts.time };
}

const german = (iso) => iso.split('-').reverse().join('.');
const block = (name, rows) => `<div class="${name}">${rows.map((cells) => `<div>${cells.map((c) => `<div>${c}</div>`).join('')}</div>`).join('')}</div>`;

/**
 * the daily PDF a notice links: only the PDF of the notice's own day (order 204: the notice of
 * 17.09.2026 linked the stored daily PDF of 02.12.2026), else none
 */
export const pdfForNotice = (pdf, date) => (pdf?.url && pdf.date && pdf.date === date ? pdf : null);

/** the notice page: { path, title, html } (the overlay's markup, a metadata block last) */
export function noticePage({
  rows, date, seq, file = '', pdf = null,
}) {
  const title = `Aussetzung der Preisfeststellung – ${german(date)} (Nr. ${seq})`;
  const table = block('table', [
    ['Nr.', 'ISIN', 'Name', 'Marktsegment', 'Wertpapierart', 'Antragstyp'],
    ...rows.map((r) => [r.nr ?? '', r.isin, r.name, r.segment, r.type, r.request].map(esc)),
  ]);
  const intro = `<p>Bekanntmachung vom ${german(date)} (Nr. ${seq}): ${rows.length} Wertpapier${rows.length === 1 ? '' : 'e'}.</p>`;
  const daily = pdfForNotice(pdf, date);
  const pdfLine = daily ? `<p><a href="${esc(daily.url)}">Tägliche Bekanntmachung Freiverkehr (PDF, ${german(daily.date)})</a></p>` : '';
  const source = `<p>Aus der Datei ${esc(file)} des Import Centers (Plan 394), ohne Bearbeitung veröffentlicht.</p>`;
  const meta = block('metadata', [
    ['<p>Title</p>', `<p>${esc(title)}</p>`],
    ['<p>Description</p>', `<p>Aussetzung der Preisfeststellung: ${rows.length} Wertpapier${rows.length === 1 ? '' : 'e'} (${german(date)}).</p>`],
    ['<p>Robots</p>', '<p>noindex, nofollow</p>'],
  ]);
  const html = `<!DOCTYPE html>
<html><head><title>${esc(title)}</title></head><body><header></header><main>
<div><h1 id="aussetzung-der-preisfeststellung">Aussetzung der Preisfeststellung</h1>${intro}</div>
<div>${table}</div>
<div>${pdfLine}${source}${meta}</div>
</main><footer></footer></body></html>`;
  return { path: `/dbg-de/feeds/aussetzung/${date}-${seq}`, title, html };
}

/** the latest day's files (in order of their numbers), an ISIN once (the later file wins) */
export function currentSuspensions(files) {
  const date = (files || []).map((f) => f.date).sort().pop() || null;
  const day = (files || []).filter((f) => f.date === date).sort((a, b) => a.seq - b.seq);
  const rows = new Map();
  day.forEach((f) => f.rows.forEach((r) => rows.set(r.isin, { ...r, seq: f.seq })));
  return {
    date,
    files: day.length,
    rows: [...rows.values()].map(({ seq, ...r }) => r),
  };
}
