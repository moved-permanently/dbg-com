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

test('snapshotLine: the note under a static price snapshot, in the page language', () => {
  const d = new Date('2026-12-01T19:39:00Z');
  assert.equal(snapshotLine('en', d), 'Snapshot of www.eurex.com prices, 01 Dec 2026, 20:39 CET (not updated).');
  assert.equal(snapshotLine('de', d), 'Momentaufnahme der Kurse auf www.eurex.com, 01.12.2026, 20:39 MEZ (nicht aktualisiert).');
});
