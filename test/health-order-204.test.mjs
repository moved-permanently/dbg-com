import { test } from 'node:test';
import assert from 'node:assert/strict';
import { smokePlan, exampleFromList } from '../tools/health/api-smoke-core.mjs';
import { linkTarget, SITES } from '../tools/health/checks.mjs';
import { OPENAPI } from '../tools/workers/dbg-edge/src/api/openapi.js';
import { FILES_PREFIX } from '../tools/workers/dbg-edge/src/import/suspension-store.js';
import { noticePage, pdfForNotice, suspensionRows } from '../tools/workers/dbg-edge/src/import/suspensions.js';

// order 204, nightly run 47250879526. 1: GET /api/vendors/500017 answered 404: 500017 is the
// description's example and the vendor list now runs on DBG's own files, whose numbers differ and
// change with each file. The detail check takes a number from the list first (x-example-from);
// the description keeps its example as an invented number and says so
test('smokePlan: the vendor detail names the list its number comes from', () => {
  const entry = smokePlan(OPENAPI).find((e) => e.path === '/api/vendors/{id}');
  assert.ok(entry, 'the vendor detail is in the plan');
  assert.deepEqual(entry.from, { path: '/api/vendors', pick: 'vendors.0.id', param: 'id' });
  const param = OPENAPI.paths['/api/vendors/{id}'].get.parameters.find((p) => p.name === 'id');
  assert.match(param.description, /invented/i);
  assert.equal(smokePlan(OPENAPI).find((e) => e.path === '/api/vendors').from, null);
});

test('exampleFromList: the detail address with a value of the list answer', () => {
  const entry = { path: '/api/vendors/{id}', url: '/api/vendors/500017', from: { path: '/api/vendors', pick: 'vendors.0.id', param: 'id' } };
  assert.equal(exampleFromList(entry, { vendors: [{ id: 731204 }, { id: 9 }] }), '/api/vendors/731204');
  assert.equal(exampleFromList({ ...entry, from: { ...entry.from, pick: 'vendors.1.slug' } }, { vendors: [{}, { slug: 'a b/c' }] }), '/api/vendors/a%20b%2Fc');
  assert.equal(exampleFromList(entry, { vendors: [] }), null);
  assert.equal(exampleFromList(entry, null), null);
  assert.equal(exampleFromList({ ...entry, from: null }, { vendors: [{ id: 1 }] }), '/api/vendors/500017');
});

// 2: "broken link …aem.live/dbg-de/feeds/dokumente/sus-announcement.pdf (404)": the Worker serves
// the kept files on the group's public host, not aem.live; the check asks the public host
test('linkTarget: the Worker\'s kept files are checked on the public host', () => {
  const from = `${SITES.dbg.live}/dbg-de/feeds/aussetzung/2026-12-02-1`;
  assert.equal(FILES_PREFIX, '/dbg-de/feeds/dokumente/');
  assert.equal(linkTarget(`${SITES.dbg.brand}/dbg-de/feeds/dokumente/sus-announcement.pdf`, from), `${SITES.dbg.brand}/dbg-de/feeds/dokumente/sus-announcement.pdf`);
  assert.equal(linkTarget('/dbg-de/feeds/dokumente/sus-announcement.pdf', from), `${SITES.dbg.brand}/dbg-de/feeds/dokumente/sus-announcement.pdf`);
  assert.equal(linkTarget('/dbg-de/feeds/aussetzung/2026-12-02-1', from), `${SITES.dbg.live}/dbg-de/feeds/aussetzung/2026-12-02-1`);
  assert.equal(linkTarget('/api/suspensions', from), `${SITES.dbg.brand}/api/suspensions`);
});

// 3: the notice of 17.09.2026 (Nr. 12) linked "Tägliche Bekanntmachung Freiverkehr (PDF,
// 02.12.2026)": the stored daily PDF of another day. A notice links the daily PDF only of its day
test('pdfForNotice: the daily PDF only when its date is the notice\'s date', () => {
  const pdf = { url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/dokumente/sus-announcement.pdf', date: '2026-12-02' };
  assert.equal(pdfForNotice(pdf, '2026-12-02'), pdf);
  assert.equal(pdfForNotice(pdf, '2026-09-17'), null);
  assert.equal(pdfForNotice({ ...pdf, date: null }, '2026-12-02'), null);
  assert.equal(pdfForNotice(null, '2026-12-02'), null);
});

test('noticePage: a notice of another day than the PDF has no PDF line', () => {
  const rows = suspensionRows([{
    nr: '1', isin: 'XT000TEST016', name: 'TESTDATEN ALPHA AG', segment: 'Freiverkehr', type: 'Aktie', request: 'Aussetzung',
  }]);
  const pdf = { url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/dokumente/sus-announcement.pdf', date: '2026-12-02' };
  const other = noticePage({ rows, date: '2026-09-17', seq: 12, file: 'x_394_Web_Sus_Announcement_260917_12.xls', pdf });
  assert.doesNotMatch(other.html, /Tägliche Bekanntmachung|sus-announcement\.pdf/);
  const same = noticePage({ rows, date: '2026-12-02', seq: 1, file: 'x_394_Web_Sus_Announcement_261202_1.xls', pdf });
  assert.match(same.html, /Tägliche Bekanntmachung Freiverkehr \(PDF, 02\.12\.2026\)/);
});
