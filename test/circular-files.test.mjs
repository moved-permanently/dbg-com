/* order 203b: the circulars' attachment PDFs become our files. Each PDF of a circular's "Further
   information" list is kept as it came (D1 files, as the suspension PDF) and served from
   eurex.goeslive.today under the circular's list (/ex-en/find/circulars/files/<www id>/<name>);
   the page links our copy, www only for one not copied yet, failed or too large; a PDF copied in
   a later run gets its link into the stored page; /api/status and the readiness line count them.
   Invented names and addresses ("Testdaten"). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  circularFilePath, circularFilePrefix, circularPage, withPdfLinks, pdfCounts, MAX_PDF_BYTES,
} from '../tools/workers/dbg-edge/src/import/circulars.js';
import { circularPlanVerdict } from '../tools/smoke/checks.mjs';

const BLOB = 'https://www.eurex.com/resource/blob/5000001/0a1b2c3d4e5f/data/Testdaten_Circular_083_26_en_Attach1.pdf';
const BLOB2 = 'https://www.eurex.com/resource/blob/5000002/ffeeddcc/data/Testdaten Rundschreiben Anlage (2).pdf';

test('circularFilePath: a www.eurex.com attachment PDF under its circular\'s list, files/<www id>/<name> (characters outside a-z, 0-9, ., _ and - as -); anything else null', () => {
  assert.equal(circularFilePath(BLOB, 'en'), '/ex-en/find/circulars/files/5000001/Testdaten_Circular_083_26_en_Attach1.pdf');
  assert.equal(circularFilePath(BLOB2, 'de'), '/ex-de/ressourcen/rundschreiben/files/5000002/Testdaten-Rundschreiben-Anlage-2-.pdf');
  assert.equal(circularFilePath(BLOB.replace('.pdf', '.xlsx'), 'en'), null, 'not a PDF');
  assert.equal(circularFilePath('https://www.eurex.com/ex-en/x.pdf', 'en'), null, 'not an attachment blob');
  assert.equal(circularFilePath('https://example.com/resource/blob/1/a/data/x.pdf', 'en'), null, 'not www.eurex.com');
  assert.deepEqual([circularFilePrefix('en'), circularFilePrefix('de')], ['/ex-en/find/circulars/files/', '/ex-de/ressourcen/rundschreiben/files/']);
  assert.equal(MAX_PDF_BYTES, 1950000, 'a D1 row holds at most 2,000,000 bytes');
});

const DETAIL = `<html><div class="topline"><div class="dbx-tagline-date__topline"> <span id="">Dec 01, 2026</span></div></div>
<div class="dbx-article-header"><h1 class="dbx-heading dbx-article-header__heading">Testdaten Circular</h1><div class="dbx-article-header__teaser-text"> Eurex Circular 083/26 Testdaten </div></div>
<div class="dbx-container dbx-richtext"><div><p>See <a href="/resource/blob/5000009/aa/data/Inline_Testdaten.pdf">the inline PDF</a>.</p></div></div>
<aside class="dbx-linklist dbx-linklist--aside"><h2 class="dbx-linklist__heading">Further information</h2><ul>
<li><a href="/resource/blob/5000001/0a1b2c3d4e5f/data/Testdaten_Circular_083_26_en_Attach1.pdf" class="dbx-link">Attachment 1</a></li>
<li><a href="/resource/blob/5000003/bb/data/Testdaten_Attach2.pdf" class="dbx-link">Attachment 2</a></li>
<li><a href="/resource/blob/5000004/cc/data/Testdaten_Sheet.xlsx" class="dbx-link">Workbook</a></li></ul></aside></html>`;

test('circularPage: the further-information block links our copy of a PDF that is kept, www for one that is not (or not a PDF); a PDF in the text stays a www link', () => {
  const kept = new Map([[BLOB, '/ex-en/find/circulars/files/5000001/Testdaten_Circular_083_26_en_Attach1.pdf']]);
  const page = circularPage({ item: { url: 'https://www.eurex.com/ex-en/find/circulars/circular-1' }, html: DETAIL, files: kept });
  assert.match(page.html, /<li><a href="\/ex-en\/find\/circulars\/files\/5000001\/Testdaten_Circular_083_26_en_Attach1\.pdf">Attachment 1<\/a><\/li>/);
  assert.match(page.html, /<li><a href="https:\/\/www\.eurex\.com\/resource\/blob\/5000003\/bb\/data\/Testdaten_Attach2\.pdf">Attachment 2<\/a><\/li>/);
  assert.match(page.html, /<li><a href="https:\/\/www\.eurex\.com\/resource\/blob\/5000004\/cc\/data\/Testdaten_Sheet\.xlsx">Workbook<\/a><\/li>/);
  assert.match(page.html, /href="https:\/\/www\.eurex\.com\/resource\/blob\/5000009\/aa\/data\/Inline_Testdaten\.pdf"/, 'the text\'s PDF stays www');
  assert.deepEqual(page.pdfs, [
    'https://www.eurex.com/resource/blob/5000001/0a1b2c3d4e5f/data/Testdaten_Circular_083_26_en_Attach1.pdf',
    'https://www.eurex.com/resource/blob/5000003/bb/data/Testdaten_Attach2.pdf',
  ], 'the attachment PDFs (not the workbook, not the text\'s)');
  // without files: all www, as before
  assert.doesNotMatch(circularPage({ item: { url: 'https://www.eurex.com/ex-en/find/circulars/circular-1' }, html: DETAIL }).html, /\/files\//);
});

test('withPdfLinks: a stored page\'s link to a www PDF becomes our copy\'s, only in href attributes, every occurrence; others unchanged', () => {
  const html = `<ul><li><a href="${BLOB}">Attachment 1</a></li></ul><p>${BLOB}</p><a href="https://www.eurex.com/resource/blob/5000003/bb/data/Testdaten_Attach2.pdf">2</a><a href="${BLOB}">again</a>`;
  const out = withPdfLinks(html, new Map([[BLOB, '/ex-en/find/circulars/files/5000001/Testdaten_Circular_083_26_en_Attach1.pdf']]));
  assert.equal((out.match(/href="\/ex-en\/find\/circulars\/files\/5000001\//g) || []).length, 2);
  assert.ok(out.includes(`<p>${BLOB}</p>`), 'text is not touched');
  assert.ok(out.includes('href="https://www.eurex.com/resource/blob/5000003/'));
  assert.equal(withPdfLinks(html, new Map()), html);
});

test('pdfCounts: the attachment PDFs of the copied circulars: total, copied, failed (also those tried again), left (not copied yet, a retry too), too large, the bytes kept', () => {
  const rows = [
    { state: 'copied', size: 1000, tries: 0 },
    { state: 'copied', size: 2500, tries: 1 },
    { state: 'failed', size: null, tries: 1 },
    { state: 'failed', size: null, tries: 3 },
    { state: 'large', size: 2100000, tries: 0 },
    { state: 'pending', size: null, tries: 0 },
  ];
  assert.deepEqual(pdfCounts(rows, { maxTries: 3 }), {
    total: 6, copied: 2, failed: 2, left: 2, large: 1, bytes: 3500,
  });
  assert.deepEqual(pdfCounts([], { maxTries: 3 }), {
    total: 0, copied: 0, failed: 0, left: 0, large: 0, bytes: 0,
  });
});

test('circularPlanVerdict: the PDFs counted on the line (copied, left, failed, the size kept)', () => {
  const now = Date.parse('2026-12-04T11:10:00Z');
  const v = circularPlanVerdict({
    at: '2026-12-04T11:04:30Z', ok: true, total: 218, copied: 24, exists: 1, failed: 0, left: 193, limit: 25,
    pdfs: {
      total: 23, copied: 21, failed: 1, left: 1, large: 0, bytes: 5767168,
    },
  }, now);
  assert.match(v.detail, /PDFs: 21 of 23 copied \(5\.5 MB\), 1 failed, 1 left/);
  const done = circularPlanVerdict({
    at: '2026-12-04T11:04:30Z', ok: true, total: 218, copied: 217, exists: 1, failed: 0, left: 0,
    pdfs: {
      total: 211, copied: 210, failed: 0, left: 0, large: 1, bytes: 53000000,
    },
  }, now);
  assert.equal(done.status, 'OK');
  assert.match(done.detail, /PDFs: 210 of 211 copied \(50\.5 MB\), 1 too large for a copy \(a link to www\)/);
});

test('circularPage (page version 2): the metadata sets the Eurex theme, as every Eurex page has it; withEurexTheme gives a stored copy the row once', async () => {
  const { withEurexTheme } = await import('../tools/workers/dbg-edge/src/import/circulars.js');
  const page = circularPage({ item: { url: 'https://www.eurex.com/ex-en/find/circulars/circular-1' }, html: DETAIL }).html;
  assert.match(page, /<div class="metadata"><div><div>Image<\/div><div>\/default-meta-image\.png<\/div><\/div><div><div>Theme<\/div><div>eurex<\/div><\/div>/);
  const old = page.replace('<div><div>Theme</div><div>eurex</div></div>', '');
  assert.notEqual(old, page);
  assert.equal(withEurexTheme(old), page);
  assert.equal(withEurexTheme(page), page, 'once');
  assert.equal(withEurexTheme('<main><p>x</p></main>'), '<main><p>x</p></main>');
});
