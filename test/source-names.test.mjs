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

/*
 * order 163: no half-translated source line on German pages. The texts below are every meta.source
 * a block shows on a German page (site search, news-feed with every source, market data, product
 * search, archive, content API, Service Status, vendor list and suspensions); each must come out
 * fully German, no English part left. "Eurex (www.eurex.com)" is a name and stays.
 */
// German uses "Feed" and "News" as loanwords (Demo-Feed, Eurex-News): not in the list
const ENGLISH_WORDS = /\b(the|of|and|ranked|as|search|indexes|brand|sites|published|page|press|releases|announcements|notifications|imports)\b/i;
const SHOWN_ON_GERMAN_PAGES = [
  'Query indexes of the brand sites',
  'Query indexes of the brand sites, ranked as the site search',
  'Eurex circulars, Deutsche Börse press releases',
  'Eurex circulars, Deutsche Börse press releases, Demo feed imports',
  'Eurex news',
  'Eurex circulars',
  'Deutsche Börse press releases',
  'Deutsche Börse ad-hoc announcements',
  'Deutsche Börse notifications of major holdings',
  'Deutsche Börse other regulatory announcements',
  'Demo feed imports',
  'Simulated index feed for the demo (previous close: Eurex)',
  'Xetra tradable instruments and Eurex products (public reference data) plus invented certificates and warrants (test data)',
  'Archive of the published pages',
  'Published page (Edge Delivery Services)',
  'Service Status of www.deutsche-boerse.com (automatically generated messages; times CE(S)T)',
];

test('order 163: the site search\'s source is German as a whole, not "Seitenindizes der Markenseiten, ranked as the site search"', () => {
  assert.equal(localSource('Query indexes of the brand sites, ranked as the site search', 'de'), 'Seitenindizes der Markenseiten, in der Reihenfolge der Seitensuche');
  assert.equal(sourceLine({ source: 'Query indexes of the brand sites, ranked as the site search' }, 'de'), 'Quelle: Seitenindizes der Markenseiten, in der Reihenfolge der Seitensuche');
  assert.equal(localSource('Eurex news', 'de'), 'Eurex-News', 'as news.js names it for German feeds');
});

test('order 163: every source a block shows on a German page is fully German', () => {
  SHOWN_ON_GERMAN_PAGES.forEach((en) => {
    const de = localSource(en, 'de');
    assert.notEqual(de, en, en);
    assert.doesNotMatch(de.replace(/www\.\S+|Edge Delivery Services/g, ''), ENGLISH_WORDS, `${en} -> ${de}`);
  });
  assert.equal(localSource('Eurex (www.eurex.com)', 'de'), 'Eurex (www.eurex.com)', 'a name');
});
