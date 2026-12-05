import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linkTarget, SITES, KEPT_FILES } from '../tools/health/checks.mjs';
import { FILES_PREFIX } from '../tools/workers/dbg-edge/src/import/suspension-store.js';
import { circularFilePrefix } from '../tools/workers/dbg-edge/src/import/circulars.js';

// order 208, nightly run 47491849415: 209 broken links …aem.live/ex-en/find/circulars/files/<id>/
// <name>.pdf and …/ex-de/ressourcen/rundschreiben/files/<id>/<name>.pdf (404) from the circular
// copies. The Worker serves the circulars' kept attachment PDFs on the Eurex host (order 203b),
// as it serves the group's kept files on the group host (order 204); the check asks that host
test('KEPT_FILES: the prefixes the Worker serves kept files under, per site', () => {
  assert.deepEqual(KEPT_FILES, {
    dbg: [FILES_PREFIX],
    eurex: [circularFilePrefix('en'), circularFilePrefix('de')],
  });
  assert.deepEqual(KEPT_FILES.eurex, ['/ex-en/find/circulars/files/', '/ex-de/ressourcen/rundschreiben/files/']);
});

test('the Worker routes kept files under the same prefixes (no drift)', () => {
  const index = readFileSync(new URL('../tools/workers/dbg-edge/src/index.js', import.meta.url), 'utf8');
  assert.match(index, /url\.pathname\.startsWith\(FILES_PREFIX\)/);
  assert.match(index, /\[circularFilePrefix\('en'\), circularFilePrefix\('de'\)\]\.some\(/);
});

test('linkTarget: the circulars\' attachment PDFs are checked on the Eurex host', () => {
  const en = `${SITES.eurex.live}/ex-en/find/circulars/circular-5678152`;
  const de = `${SITES.eurex.live}/ex-de/ressourcen/rundschreiben/circular-5678154`;
  const pdfEn = '/ex-en/find/circulars/files/5678152/Eurex_Circular_001_26_en_Attach1.pdf';
  const pdfDe = '/ex-de/ressourcen/rundschreiben/files/5678154/Eurex_Rundschreiben_001_26.pdf';
  assert.equal(linkTarget(pdfEn, en), `${SITES.eurex.brand}${pdfEn}`);
  assert.equal(linkTarget(`${SITES.eurex.live}${pdfDe}`, de), `${SITES.eurex.brand}${pdfDe}`);
  assert.equal(linkTarget(`${SITES.eurex.brand}${pdfEn}`, en), `${SITES.eurex.brand}${pdfEn}`);
  // the circular pages and the lists stay on aem.live
  assert.equal(linkTarget('/ex-en/find/circulars/circular-5678152', en), `${SITES.eurex.live}/ex-en/find/circulars/circular-5678152`);
  assert.equal(linkTarget('/ex-de/ressourcen/rundschreiben', de), `${SITES.eurex.live}/ex-de/ressourcen/rundschreiben`);
  // each site's kept files only on its own host: the group's prefix on Eurex is a page path
  assert.equal(linkTarget('/dbg-de/feeds/dokumente/x.pdf', en), `${SITES.eurex.live}/dbg-de/feeds/dokumente/x.pdf`);
  const group = `${SITES.dbg.live}/dbg-de`;
  assert.equal(linkTarget('/dbg-de/feeds/dokumente/sus-announcement.pdf', group), `${SITES.dbg.brand}/dbg-de/feeds/dokumente/sus-announcement.pdf`);
  assert.equal(linkTarget('/ex-en/find/circulars/files/1/a.pdf', group), `${SITES.dbg.live}/ex-en/find/circulars/files/1/a.pdf`);
});
