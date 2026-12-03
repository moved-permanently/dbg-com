import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageDescription } from '../tools/importer/transformers/eurex-cleanup.js';

// order 169: when www gives a page no description, the page's own first real text becomes it, or
// for a pure result list its title and list type, in the page language; never the newsletter
// teaser, which Edge Delivery took on the English sector lists ("Subscribe for monthly insights")
test('pageDescription: the first real text of the page', () => {
  assert.equal(pageDescription({
    lang: 'de',
    title: 'STOXX® Select Indizes',
    texts: ['Produkte', 'STOXX® Select Indizes messen die Entwicklung der Aktien mit den höchsten Dividendenzahlungen.'],
  }), 'STOXX® Select Indizes messen die Entwicklung der Aktien mit den höchsten Dividendenzahlungen.');
});

test('pageDescription: never the newsletter teaser or a line to www', () => {
  assert.equal(pageDescription({
    lang: 'en',
    title: 'EURO STOXX® Sector Index Futures',
    texts: ['Subscribe for monthly insights on Fixed Income, Equity, Equity Index, Repo, Volatility, product news and events.', 'All 23 results on www.eurex.com for this product list'],
    cards: ['EURO STOXX® Banks Futures (FESB)', 'EURO STOXX® Automobiles & Parts Futures (FESA)'],
  }), 'EURO STOXX Sector Index Futures: all futures');
});

test('pageDescription: a pure result list gets its title and list type in the page language', () => {
  const cards = ['STOXX® Europe 600 Banks Futures (FSTB)', 'STOXX® Europe 600 Banks Options (OSTB)'];
  assert.equal(pageDescription({
    lang: 'de', title: 'STOXX® Europe 600 Banks', texts: [], cards,
  }), 'STOXX Europe 600 Banks: alle Futures und Optionen');
  assert.equal(pageDescription({
    lang: 'en', title: 'STOXX® Europe 600 Banks', texts: [], cards,
  }), 'STOXX Europe 600 Banks: all futures and options');
  assert.equal(pageDescription({ lang: 'de', title: 'STOXX® Select Indizes', cards: ['STOXX® Select Dividend 30 Index Optionen (OSD3)'] }), 'STOXX Select Indizes: alle Optionen');
  assert.equal(pageDescription({ lang: 'en', title: 'Government bonds', cards: ['Euro-Bund Futures (FGBL)', 'Euro-BTP Futures (FBTP)'] }), 'Government bonds: all futures');
  assert.equal(pageDescription({ lang: 'en', title: 'Podcast', cards: ['Episode 1: VSTOXX in times of stress'] }), 'Podcast: all products');
});

test('pageDescription: a long text ends at a sentence or a word, within 160 characters', () => {
  const long = 'The reference data API offers a central source for any kind of Eurex reference data. It covers products, instruments, trading hours and holidays across all markets, and it is free of charge for everyone who signs up.';
  const d = pageDescription({ lang: 'en', title: 'Reference data API', texts: [long] });
  assert.equal(d, 'The reference data API offers a central source for any kind of Eurex reference data.');
  const oneSentence = 'Eurex members and their clients can trade a broad range of futures and options on European and global benchmarks including equity indexes, interest rates, volatility, currencies and commodities without delay';
  const e = pageDescription({ lang: 'en', title: 'Markets', texts: [oneSentence] });
  assert.ok(e.length <= 160, e);
  assert.ok(e.endsWith('…'), e);
  assert.ok(oneSentence.startsWith(e.slice(0, -1)), e);
});

// a list of something else than products is named after what it holds (the cards' category line:
// "Veranstaltung | Belgien | …"), else "entries"; the events list was "alle Produkte"
test('pageDescription: a list of events, members or publications says so', () => {
  assert.equal(pageDescription({
    lang: 'de', title: 'Veranstaltungen', cards: ['Derivatives Forum'], labels: ['Veranstaltung', 'Veranstaltung'],
  }), 'Veranstaltungen: alle Veranstaltungen');
  assert.equal(pageDescription({
    lang: 'en', title: 'Market makers', cards: ['ABN AMRO Clearing'], labels: ['Market Makers'],
  }), 'Market makers: all market makers');
  assert.equal(pageDescription({
    lang: 'de', title: 'Börsenmitglieder', cards: ['Bank A'], labels: ['Börsenmitglied'],
  }), 'Börsenmitglieder: alle Börsenmitglieder');
  assert.equal(pageDescription({
    lang: 'en', title: 'Archive', cards: ['Something'], labels: ['Whatever'],
  }), 'Archive: all entries');
  assert.equal(pageDescription({
    lang: 'de', title: 'Aktienindex-Dividendenderivate', cards: ['EURO STOXX 50 Index Dividend Futures (FEXD)'], labels: ['Produkte'],
  }), 'Aktienindex-Dividendenderivate: alle Futures');
});

// contact lists: cards without a heading, only their category line (Contact, Kontakt, Market
// Makers, Exchange Participant, Börsenmitglied); the live pages showed a postal address
test('pageDescription: a contact or member list named by its category lines alone', () => {
  assert.equal(pageDescription({
    lang: 'de', title: 'Adressen', labels: ['Kontakt', 'Kontakt'],
  }), 'Adressen: alle Kontakte');
  assert.equal(pageDescription({
    lang: 'en', title: 'Third party information providers', labels: ['Exchange Participant'],
  }), 'Third party information providers: all exchange participants');
  assert.equal(pageDescription({
    lang: 'en', title: 'Market makers futures', labels: ['Market Makers'],
  }), 'Market makers futures: all market makers');
});

// the cards' other lines: dated notices (Production Newsboard), dated downloads (monthly
// statistics), and the category line saying what the products are (Equity TRF: "Products |
// Equity Total Return Futures" over "3i Group (TIII)"); a card line "Member ID: …" is no category
test('pageDescription: notices, files and products named from all card lines', () => {
  assert.equal(pageDescription({
    lang: 'de', title: 'Production Newsboard', cards: ['XEUR: Trading Halt in Solactive Index Futures (QMEG)'], lines: ['26. Nov 2026 17:55'],
  }), 'Production Newsboard: alle Meldungen');
  assert.equal(pageDescription({
    lang: 'de', title: 'Monatsstatistiken', cards: ['Übersichtsstatistik'], lines: ['02. Dez. 2026', 'Download (XLS)'],
  }), 'Monatsstatistiken: alle Dateien');
  assert.equal(pageDescription({
    lang: 'en', title: 'Equity Total Return Futures', cards: ['3i Group (TIII)', '3M (TMMM)'], labels: ['Products'], lines: ['Products | Equity Total Return Futures'],
  }), 'Equity Total Return Futures: all futures');
  assert.equal(pageDescription({
    lang: 'en', title: 'Addresses', labels: ['Contact', 'Contact', 'Member ID: TPIXT'],
  }), 'Addresses: all contacts');
});

// order 174: Chinese text has no spaces between words; a CJK text of 20 characters or more is
// real text (the TC LTIR page took an English link line, "Notified Bonds | Deliverable Bonds …")
test('pageDescription: a Chinese paragraph counts as real text', () => {
  assert.equal(pageDescription({
    lang: 'en',
    title: '歐洲长期利率',
    texts: ['歐洲期貨交易所的長期利率衍生品涵蓋德國、法國、義大利和西班牙政府債券期貨及期權。', 'Notified Bonds | Deliverable Bonds and Conversion Factors'],
  }), '歐洲期貨交易所的長期利率衍生品涵蓋德國、法國、義大利和西班牙政府債券期貨及期權。');
  assert.equal(pageDescription({ lang: 'en', title: 'x', texts: ['短文本'] }), '');
});

test('pageDescription: nothing to say gives nothing', () => {
  assert.equal(pageDescription({ lang: 'en', title: 'Sitemap', texts: ['Sitemap'] }), '');
  assert.equal(pageDescription({
    lang: 'de', title: '', texts: [], cards: [],
  }), '');
});
