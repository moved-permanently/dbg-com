/* order 153: German search: inflected forms (-e, -en, -n, -er, -s) and the parts of compounds, for lang=de only; English unchanged; an exact title match first */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  prepare, search, germanStem, compoundParts, vocabulary, markWords,
} from '../blocks/site-search/search.js';

const NOW = Date.parse('2026-12-02T15:00:00Z');
const page = (path, title, description = '', brand = 'dbg', lang = 'de') => ({
  path, title, description, brand, lang, type: 'page', lastModified: 1796000000,
});
/* a small German set as the index has it: title, description and path only */
const FIXTURE = [
  page('/dbg-de/investor-relations/hauptversammlung-2026', 'Hauptversammlung', 'Alle Informationen zur ordentlichen Hauptversammlung'),
  page('/dbg-de/investor-relations/hauptversammlung-2025', 'Hauptversammlung 2025', 'Abstimmungsergebnisse und Reden'),
  page('/dbg-de/investor-relations/hauptversammlung-2026/hv-archiv', 'Archiv', 'Die Hauptversammlungen der vergangenen Jahre'),
  page('/dbg-de/investor-relations/finanzkalender', 'Finanzkalender', 'Termine für Aktionäre'),
  page('/dbg-de/ueber-uns/kapitalmarktunion', 'Kapitalmarktunion', 'Ein europäischer Kapitalmarkt'),
  page('/dbg-de/investor-relations/kapitalmarkttag-2025', 'Kapitalmarkttag 2025', 'Strategie und Ziele bis 2030'),
  page('/dbg-de/maerkte/eventflaeche', 'Die Eventfläche – Ihre Bühne am Kapitalmarkt'),
  page('/dbg-de/maerkte/notifizierte-anleihen', 'Notifizierte Anleihen', 'Liste der Anleihen'),
  page('/dbg-de/maerkte/unternehmensanleihe', 'Die Unternehmensanleihe', 'Finanzierung über den Kapitalmarkt'),
  page('/ex-de/maerkte/zins/staatsanleihen', 'Staatsanleihen-Futures', 'Kontrakte auf deutsche Staatsanleihen', 'eurex'),
  page('/ex-de/handel/terminmarkt', 'Der Terminmarkt', 'Handel an der Terminbörse', 'eurex'),
  page('/ex-de/maerkte/idx/dax/dax-futures-141170', 'DAX-Futures', 'Kontraktwert und Kontrakte', 'eurex'),
  page('/ex-de/ressourcen/rundschreiben', 'Rundschreiben', 'Alle Rundschreiben der Eurex', 'eurex'),
  page('/ex-de/handel/kontrakte', 'Kontrakte an der Terminbörse', 'Alle Kontrakte', 'eurex'),
  page('/ex-de/maerkte/aktienoptionen', 'Aktienoptionen', 'Optionen auf Aktien', 'eurex'),
  page('/ex-de/maerkte/option-auf-dax', 'Option auf den DAX', '', 'eurex'),
  page('/dbg-en/investor-relations/annual-general-meeting-2026', 'Annual General Meeting', 'All information on the meeting', 'dbg', 'en'),
  page('/dbg-en/investor-relations/bond', 'Bond', 'Our bond', 'dbg', 'en'),
  page('/dbg-en/investor-relations/bonds', 'Bonds', 'Share & bonds', 'dbg', 'en'),
  page('/ex-en/markets/options', 'Equity Options', 'Trade options', 'eurex', 'en'),
];
const entries = prepare(FIXTURE);
const paths = (q, lang = 'de') => search(entries, { q, lang }, NOW).items.map((x) => x.entry.item.path);
const titles = (q, lang = 'de') => search(entries, { q, lang }, NOW).items.map((x) => x.entry.item.title);

test('germanStem: one inflection ending off (longest first), the stem keeps at least 4 letters; folded input', () => {
  assert.equal(germanStem('hauptversammlungen'), 'hauptversammlung');
  assert.equal(germanStem('anleihen'), 'anleih');
  assert.equal(germanStem('anleihe'), 'anleih');
  assert.equal(germanStem('optionen'), 'option');
  assert.equal(germanStem('rundschreiben'), 'rundschreib');
  assert.equal(germanStem('mitglieder'), 'mitglied');
  assert.equal(germanStem('kapitalmarkts'), 'kapitalmarkt');
  assert.equal(germanStem('kapitalmarkt'), 'kapitalmarkt', 'no ending: unchanged');
  assert.equal(germanStem('kurse'), 'kurs');
  assert.equal(germanStem('kurs'), 'kurs', 'too short to cut');
  assert.equal(germanStem('dax'), 'dax');
});

test('compoundParts: a word no page has splits into known words (longest head first, a linking s allowed); a known word does not split', () => {
  const vocab = vocabulary(entries);
  assert.deepEqual(compoundParts('kapitalmarkttage', vocab), []);
  const v2 = vocabulary(prepare(FIXTURE.filter((p) => !/kapitalmarkttag/.test(p.path))));
  assert.deepEqual(compoundParts('kapitalmarkttag', v2), ['kapitalmarkt'], 'the tail "tag" is too short to search alone');
  assert.deepEqual(compoundParts('terminkontrakt', vocab), ['termin', 'kontrakt']);
  assert.deepEqual(compoundParts('kapitalmarkt', vocab), [], 'pages have it: no split');
  assert.deepEqual(compoundParts('hauptversammlung', vocab), []);
  assert.deepEqual(compoundParts('xyzqwertz', vocab), [], 'no known parts: nothing');
  assert.deepEqual(compoundParts('dax', vocab), []);
});

test('lang=de: the plural and inflected forms find each other (Hauptversammlung/-en, Anleihe/-n, Option/-en)', () => {
  const hv = paths('Hauptversammlung');
  assert.equal(hv.length, 3);
  assert.deepEqual(paths('Hauptversammlungen').sort(), [...hv].sort());
  assert.deepEqual(paths('Anleihe').sort(), paths('Anleihen').sort());
  assert.ok(paths('Anleihen').includes('/dbg-de/maerkte/unternehmensanleihe'), 'Anleihen finds Unternehmensanleihe');
  assert.ok(paths('Anleihe').includes('/ex-de/maerkte/zins/staatsanleihen'));
  assert.ok(paths('Optionen').includes('/ex-de/maerkte/option-auf-dax'), 'Optionen finds Option');
  assert.ok(paths('Option').includes('/ex-de/maerkte/aktienoptionen'));
  assert.deepEqual(titles('Rundschreiben')[0], 'Rundschreiben');
});

test('lang=de: compounds both ways: Kapitalmarkttag finds Kapitalmarkt pages, Kapitalmarkt finds the Kapitalmarkttag; Terminkontrakt finds the Kontrakte, the pages with both parts first', () => {
  assert.deepEqual(titles('Kapitalmarkttag'), ['Kapitalmarkttag 2025'], 'a page has the word: that page, no split');
  const v2 = prepare(FIXTURE.filter((p) => !/kapitalmarkttag/.test(p.path)));
  const tag = search(v2, { q: 'Kapitalmarkttag', lang: 'de' }, NOW).items.map((x) => x.entry.item.title);
  assert.ok(tag.includes('Kapitalmarktunion'), 'no page has the word (as live): the Kapitalmarkt pages');
  assert.equal(tag[0], 'Die Eventfläche – Ihre Bühne am Kapitalmarkt', 'the whole word Kapitalmarkt in a title first');
  assert.ok(paths('Kapitalmarkt').includes('/dbg-de/investor-relations/kapitalmarkttag-2025'));
  // the last part names the thing (a Terminkontrakt is a Kontrakt): it must match, the first adds
  const termin = paths('Terminkontrakt');
  assert.equal(termin[0], '/ex-de/handel/kontrakte', 'both parts first');
  assert.ok(termin.includes('/ex-de/maerkte/idx/dax/dax-futures-141170'));
  assert.ok(termin.includes('/ex-de/maerkte/zins/staatsanleihen'));
  assert.ok(!termin.includes('/dbg-de/investor-relations/finanzkalender'), 'Termine (dates) alone: no');
  assert.ok(!termin.includes('/ex-de/handel/terminmarkt'), 'Termin alone: no');
});

test('lang=de ranking: an exact title match first, then inflected and compound matches', () => {
  assert.equal(titles('Hauptversammlung')[0], 'Hauptversammlung');
  assert.equal(titles('Anleihen')[0], 'Notifizierte Anleihen');
  assert.equal(titles('Optionen')[0], 'Option auf den DAX', 'an inflected word in the title beats the word in a description');
  assert.equal(titles('Option')[0], 'Option auf den DAX');
  const s = search(entries, { q: 'Kapitalmarkt', lang: 'de' }, NOW).items;
  assert.ok(s[0].entry.item.title !== 'Kapitalmarkttag 2025', 'a compound is not above the word itself');
});

test('English is unchanged: lang=en and no lang give what they gave before (no stems, no compounds)', () => {
  ['bonds', 'bond', 'options', 'meeting', 'meetings', 'annual general meeting'].forEach((q) => {
    assert.deepEqual(paths(q, 'en'), paths(q, ''), q);
  });
  assert.deepEqual(paths('meetings', 'en'), [], 'no English plural folding');
  assert.deepEqual(paths('bonds', 'en'), ['/dbg-en/investor-relations/bonds']);
  assert.deepEqual(paths('Hauptversammlungen', 'en'), ['/dbg-de/investor-relations/hauptversammlung-2026/hv-archiv'], 'German forms only for a German search: in English only the page with the word itself');
});

test('markWords: the words to mark in a result (the spellings and, for German, the stems)', () => {
  assert.deepEqual(markWords('Anleihen', 'de'), [['anleihen', 'anleih']]);
  assert.deepEqual(markWords('Anleihen', 'en'), [['anleihen']]);
  assert.deepEqual(markWords('Boerse', 'de'), [['boerse', 'borse', 'boers', 'bors']]);
});

test('a few thousand entries: a German search with stems and compounds stays fast', () => {
  const words = ['derivate', 'clearing', 'börse', 'index', 'dax', 'futures', 'anleihen', 'kennzahlen', 'eurex', 'handel', 'nachhaltigkeit', 'hauptversammlung'];
  const big = Array.from({ length: 5000 }, (_, i) => ({
    brand: i % 2 ? 'eurex' : 'dbg',
    lang: 'de',
    path: `/dbg-de/x/${i}`,
    title: `${words[i % 12]} ${words[(i * 7) % 12]} ${i}`,
    description: Array.from({ length: 25 }, (__, j) => words[(i + j * 5) % 12]).join(' '),
    lastModified: 1790000000 + i * 100,
    type: 'page',
  }));
  const prepared = prepare(big);
  const t = performance.now();
  ['hauptversammlungen', 'anleihe', 'kapitalmarkttag', 'terminkontrakt', 'börse clearing', 'zzz'].forEach((q) => search(prepared, { q, lang: 'de' }, NOW));
  const ms = (performance.now() - t) / 6;
  assert.ok(ms < 30, `search ${ms.toFixed(1)} ms`);
});
