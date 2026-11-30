import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localSource } from '../scripts/source-names.js';
import { sourceLine } from '../scripts/api.js';

/* the meta.source texts of the Worker (tools/workers/dbg-edge/src), documented in docs/api/README.md */
const SOURCES = {
  'Archive of the published pages': 'Archiv der veröffentlichten Seiten',
  'Published page (Edge Delivery Services)': 'Veröffentlichte Seite (Edge Delivery Services)',
  'Query indexes of the brand sites': 'Seitenindizes der Markenseiten',
  'Simulated index feed for the demo (previous close: Eurex)': 'Simulierter Indexfeed für die Demo (Vortagesschluss: Eurex)',
  'Xetra tradable instruments and Eurex products (public reference data) plus synthetic certificates and warrants':
    'Handelbare Xetra-Instrumente und Eurex-Produkte (öffentliche Referenzdaten) sowie synthetische Zertifikate und Optionsscheine',
  'Eurex (www.eurex.com)': 'Eurex (www.eurex.com)',
};

test('every Worker source has a German name on German pages', () => {
  Object.entries(SOURCES).forEach(([en, de]) => assert.equal(localSource(en, 'de'), de, en));
});

test('the news source is a list: each part in German, unknown parts as they are', () => {
  assert.equal(
    localSource('Eurex circulars, Deutsche Börse press releases, Demo feed imports', 'de'),
    'Eurex-Rundschreiben, Pressemitteilungen der Deutsche Börse, Importe aus dem Demo-Feed',
  );
  assert.equal(localSource('Deutsche Börse press releases', 'de-DE'), 'Pressemitteilungen der Deutsche Börse');
  assert.equal(localSource('Eurex circulars, Some new feed', 'de'), 'Eurex-Rundschreiben, Some new feed');
});

test('English pages and unknown sources keep the API text', () => {
  Object.keys(SOURCES).forEach((en) => assert.equal(localSource(en, 'en'), en));
  assert.equal(localSource('Archive of the published pages', 'en-GB'), 'Archive of the published pages');
  assert.equal(localSource('Something else', 'de'), 'Something else');
  assert.equal(localSource('', 'de'), '');
  assert.equal(localSource(undefined, 'de'), '');
});

test('the source line uses the German name on German pages', () => {
  assert.equal(sourceLine({ source: 'Archive of the published pages' }, 'de'), 'Quelle: Archiv der veröffentlichten Seiten');
  assert.equal(sourceLine({ source: 'Archive of the published pages' }, 'en'), 'Source: Archive of the published pages');
  assert.equal(
    sourceLine({ source: 'Simulated index feed for the demo (previous close: Eurex)', mock: true }, 'de'),
    'Quelle: Simulierter Indexfeed für die Demo (Vortagesschluss: Eurex) · simulierte Daten für die Demo',
  );
});
