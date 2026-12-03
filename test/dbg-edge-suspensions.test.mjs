import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  suspensionRows, suspensionFile, noticePage, currentSuspensions,
} from '../tools/workers/dbg-edge/src/import/suspensions.js';
import { isPdf, pdfDate } from '../tools/workers/dbg-edge/src/import/pdf.js';

// order 162: plan 394 reads <time>_394_Web_Sus_Announcement_<yymmdd>_<n>.xls (sheet "Meta data":
// Nr., ISIN, Name, Marktsegment, Wertpapierart, Antragstyp; names padded with spaces) and
// publishes a notice "Aussetzung der Preisfeststellung"; a second plan keeps the public daily
// notice PDF as it is. Invented rows (Testdaten).
const rows = [
  {
    nr: '1', isin: 'XT000TEST016', name: 'TESTDATEN ALPHA AG                    ', segment: 'Freiverkehr', type: 'Aktie', request: 'Aussetzung',
  },
  {
    nr: '2', isin: 'XT000TEST024', name: '  TESTDATEN BETA SE  ', segment: 'Freiverkehr', type: 'Aktie', request: 'Aussetzung',
  },
];

test('suspensionRows: names trimmed, numbers read, every ISIN checked; one bad row refuses all', () => {
  const r = suspensionRows(rows);
  assert.deepEqual(r[0], {
    nr: 1, isin: 'XT000TEST016', name: 'TESTDATEN ALPHA AG', segment: 'Freiverkehr', type: 'Aktie', request: 'Aussetzung',
  });
  assert.equal(r[1].name, 'TESTDATEN BETA SE');
  assert.throws(() => suspensionRows([rows[0], { ...rows[1], isin: 'XT000TEST025' }]), /row 3: XT000TEST025 is no valid ISIN \(format or check digit\)/);
  assert.throws(() => suspensionRows([{ ...rows[0], isin: 'xt000test016' }]), /row 2: xt000test016 is no valid ISIN/);
  assert.throws(() => suspensionRows([{ ...rows[0], name: '   ' }]), /row 2: Name is empty/);
  assert.throws(() => suspensionRows([]), /no rows/);
});

test('suspensionFile: the date and number from the file name; without them the file is refused', () => {
  assert.deepEqual(suspensionFile('193730_394_Web_Sus_Announcement_261202_3.xls'), { date: '2026-12-02', seq: 3, time: '19:37:30' });
  assert.throws(() => suspensionFile('193730_394_Web_Sus_Announcement.xls'), /needs _<yymmdd>_<n>/);
});

test('noticePage: a page under /dbg-de/feeds/ with the rows, the date and the public PDF', () => {
  const page = noticePage({
    rows: suspensionRows(rows),
    date: '2026-12-02',
    seq: 3,
    file: '193730_394_Web_Sus_Announcement_261202_3.xls',
    pdf: { url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/aussetzung/sus-announcement-2026-12-02.pdf', date: '2026-12-02' },
  });
  assert.equal(page.path, '/dbg-de/feeds/aussetzung/2026-12-02-3');
  assert.equal(page.title, 'Aussetzung der Preisfeststellung – 02.12.2026 (Nr. 3)');
  assert.match(page.html, /<h1[^>]*>Aussetzung der Preisfeststellung<\/h1>/);
  assert.match(page.html, /<div class="table[^"]*">.*XT000TEST016.*TESTDATEN ALPHA AG<\/div>/s);
  assert.match(page.html, /sus-announcement-2026-12-02\.pdf/);
  assert.match(page.html, /noindex/);
  const esc = noticePage({ rows: [{ ...suspensionRows(rows)[0], name: 'A <b> & B' }], date: '2026-12-02', seq: 1 });
  assert.match(esc.html, /A &lt;b&gt; &amp; B/);
});

test('currentSuspensions: the rows of the latest day, its files in order, an ISIN once', () => {
  const files = [
    { date: '2026-12-01', seq: 1, rows: [{ isin: 'XT000TEST032', name: 'Alt' }] },
    { date: '2026-12-02', seq: 2, rows: [{ isin: 'XT000TEST024', name: 'Beta neu' }] },
    { date: '2026-12-02', seq: 1, rows: [{ isin: 'XT000TEST016', name: 'Alpha' }, { isin: 'XT000TEST024', name: 'Beta' }] },
  ];
  const c = currentSuspensions(files);
  assert.equal(c.date, '2026-12-02');
  assert.equal(c.files, 2);
  assert.deepEqual(c.rows.map((r) => [r.isin, r.name]), [['XT000TEST016', 'Alpha'], ['XT000TEST024', 'Beta neu']]);
  assert.deepEqual(currentSuspensions([]), { date: null, files: 0, rows: [] });
});

test('isPdf and pdfDate: a PDF by its header, its date from the creation date of its info', () => {
  const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Creator (Testdaten) /CreationDate (D:20261202082113+01\'00\') >> endobj\n%%EOF');
  assert.equal(isPdf(pdf), true);
  assert.equal(isPdf(new TextEncoder().encode('<html>')), false);
  assert.equal(pdfDate(pdf), '2026-12-02');
  assert.equal(pdfDate(new TextEncoder().encode('%PDF-1.4\n/ModDate (D:20261130)\n')), '2026-11-30');
  assert.equal(pdfDate(new TextEncoder().encode('%PDF-1.4\n')), null);
});
