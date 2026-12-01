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
  'Xetra tradable instruments and Eurex products (public reference data) plus invented certificates and warrants (test data)':
    'Handelbare Xetra-Instrumente und Eurex-Produkte (öffentliche Referenzdaten) sowie erfundene Zertifikate und Optionsscheine (Testdaten)',
  'Eurex (www.eurex.com)': 'Eurex (www.eurex.com)',
  'Deutsche Börse ad-hoc announcements': 'Ad-hoc-Meldungen der Deutsche Börse',
  'Deutsche Börse notifications of major holdings': 'Stimmrechtsmitteilungen der Deutsche Börse',
  'Deutsche Börse other regulatory announcements': 'Sonstige regulatorische Meldungen der Deutsche Börse',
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

test('formatAsOf: UK style on English pages (day, month, year, 24-hour), German as before', async () => {
  const { formatAsOf } = await import('../scripts/api.js');
  const tz = 'Europe/Berlin';
  assert.equal(formatAsOf('2026-11-30T15:30:00Z', 'en', tz), '30 Nov 2026, 16:30');
  assert.equal(formatAsOf('2026-11-30T15:30:00Z', 'en-GB', tz), '30 Nov 2026, 16:30');
  assert.equal(formatAsOf('2026-12-01T02:10:00Z', 'en', tz), '1 Dec 2026, 03:10', '24-hour, no AM/PM');
  assert.equal(formatAsOf('2026-11-30T15:30:00Z', 'de', tz), '30.11.26, 16:30', 'German pages exactly as before');
  assert.equal(formatAsOf('not a time', 'en', tz), '');
});

test('the source line on English pages uses the UK date', async () => {
  const { sourceLine: line } = await import('../scripts/api.js');
  const meta = { source: 'Eurex (www.eurex.com)', delayMinutes: 15, asOf: '2026-12-01T02:10:00Z' };
  assert.match(line(meta, 'en'), /^Source: Eurex \(www\.eurex\.com\) · 15 min delayed · as of \d{1,2} Dec 2026, \d{2}:10$/);
  assert.doesNotMatch(line(meta, 'en'), /AM|PM|12\/1\/26/);
  assert.match(line(meta, 'de'), /^Quelle: Eurex \(www\.eurex\.com\) · 15 Min\. verzögert · Stand \d{2}\.12\.26, \d{2}:10$/);
});
