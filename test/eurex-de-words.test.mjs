/* order 137: the few words the Eurex importer writes itself, in the page's language (/ex-de German) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importLang, importWords, snapshotLine } from '../tools/importer/parsers/eurex-utils.js';

test('importLang: German for www.eurex.com/ex-de pages, English for the rest', () => {
  assert.equal(importLang('https://www.eurex.com/ex-de/maerkte/idx/dax'), 'de');
  assert.equal(importLang('https://www.eurex.com/ex-de'), 'de');
  assert.equal(importLang('https://www.eurex.com/ex-de/'), 'de');
  assert.equal(importLang('https://www.eurex.com/ex-en/markets'), 'en');
  assert.equal(importLang('https://www.eurex.com/ex-dex'), 'en');
  assert.equal(importLang(''), 'en');
  assert.equal(importLang(undefined), 'en');
});

test('importWords: the importer\'s own labels per language', () => {
  assert.equal(importWords('en').quotes, 'Quotes');
  assert.equal(importWords('de').quotes, 'Kurse');
  assert.equal(importWords('en').onWww('Statistics'), 'Statistics on www.eurex.com');
  assert.equal(importWords('de').onWww('Statistik'), 'Statistik auf www.eurex.com');
  assert.equal(importWords('de').chartOnWww, 'Chart auf www.eurex.com');
  assert.equal(importWords('de').month, 'Monat');
  assert.equal(importWords('fr').quotes, 'Quotes', 'unknown: English');
});

test('importWords: the footer\'s heading over the Deutsche Börse Group logo (www\'s German one is empty)', () => {
  assert.equal(importWords('en').memberOf, 'A member of');
  assert.equal(importWords('de').memberOf, 'Ein Unternehmen der');
});

test('snapshotLine: the note under a static price snapshot, in the page language', () => {
  const d = new Date('2026-12-01T19:39:00Z');
  assert.equal(snapshotLine('en', d), 'Snapshot of www.eurex.com prices, 01 Dec 2026, 20:39 CET (not updated).');
  assert.equal(snapshotLine('de', d), 'Momentaufnahme der Kurse auf www.eurex.com, 01.12.2026, 20:39 MEZ (nicht aktualisiert).');
});

test('listKind: the search app\'s page by its www path, English and German (order 137)', async () => {
  const { listKind } = await import('../tools/importer/parsers/eurex-data-placeholders.js');
  assert.equal(listKind('/ex-en/search/2432!search'), 'search');
  assert.equal(listKind('/ex-de/suche/2404!search'), 'search');
  assert.equal(listKind('/ex-de/suche'), 'search');
  assert.equal(listKind('/ex-en/find/news-center/news'), 'news');
  assert.equal(listKind('/ex-de/ressourcen/news/'), 'news');
  assert.equal(listKind('/ex-en/find/circulars'), 'circulars');
  assert.equal(listKind('/ex-de/ressourcen/rundschreiben'), 'circulars');
  assert.equal(listKind('/ex-en/rules-regs/eurex-rules-regulations'), '');
  assert.equal(listKind('/ex-de/ressourcen/news/eine-meldung-1234'), '');
});

test('hasOrderBook: a German product page\'s order book counts too (Euro-Bund-Futures DE)', async () => {
  const { hasOrderBook } = await import('../tools/importer/parsers/eurex-utils.js');
  assert.equal(hasOrderBook('<iframe src="/ex-de/maerkte/int/fix/staatsanleihen/34656!fullOrderBook?rif=1"></iframe>'), true);
});

// order 150: www embeds its subscription forms (Salesforce) only in the browser; the import keeps
// a line to the form on www instead of an empty box (Rundschreiben & Newsflashes abonnieren)
test('importWords: the line to a form on www, in the page language', () => {
  assert.equal(importWords('de').formOnWww, 'Zum Formular auf www.eurex.com');
  assert.equal(importWords('en').formOnWww, 'Form on www.eurex.com');
});
