import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  localeFor, t, formatNumber, formatSigned, formatPercent, formatCompact, formatTime,
  formatMonth, trend, sortItems, pollWhileVisible,
} from '../scripts/market.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/api/${name}`, import.meta.url)));

test('German pages format in de-DE, everything else in en-GB', () => {
  assert.equal(localeFor('de'), 'de-DE');
  assert.equal(localeFor('de-CH'), 'de-DE');
  assert.equal(localeFor('en'), 'en-GB');
  assert.equal(localeFor(''), 'en-GB');
});

test('labels follow the document language and fill placeholders', () => {
  assert.equal(t('volume', 'de'), 'Volumen');
  assert.equal(t('volume', 'en'), 'Volume');
  assert.equal(t('constituents', 'de', { name: 'DAX' }), 'DAX-Werte');
  assert.equal(t('constituents', 'en-GB', { name: 'DAX' }), 'DAX constituents');
  assert.equal(t('no-such-label', 'de'), 'no-such-label');
});

test('generated instruments are labelled test data, never "synthetic" (order 52)', () => {
  assert.equal(t('testData', 'de'), 'Testdaten');
  assert.equal(t('testData', 'en'), 'test data');
  assert.equal(t('testDataNote', 'de'), 'Mit „Testdaten“ markierte Zeilen sind für die Demo erfunden (Emittenten und ISINs ausgedacht).');
  assert.equal(t('testDataNote', 'en'), 'Rows marked “test data” are invented for the demo (made-up issuers and ISINs).');
  ['de', 'en'].forEach((lang) => ['testData', 'testDataNote'].forEach((key) => assert.doesNotMatch(t(key, lang), /synthe/i)));
});

test('numbers use the locale and a dash when missing', () => {
  assert.equal(formatNumber(25373.68, 'de-DE'), '25.373,68');
  assert.equal(formatNumber(25373.68, 'en-GB'), '25,373.68');
  assert.equal(formatNumber(41234, 'en-GB', 0), '41,234');
  assert.equal(formatNumber(null, 'de-DE'), '–');
  assert.equal(formatNumber(undefined, 'de-DE'), '–');
});

test('changes carry a sign with a typographic minus', () => {
  assert.equal(formatSigned(-67.56, 'de-DE'), '−67,56');
  assert.equal(formatSigned(2.15, 'en-GB'), '+2.15');
  assert.equal(formatSigned(0, 'en-GB'), '0.00');
  assert.equal(formatPercent(-0.27, 'de-DE'), '−0,27\u00a0%');
  assert.equal(formatPercent(0.92, 'en-GB'), '+0.92%');
  assert.equal(formatPercent(null, 'en-GB'), '–');
});

test('volumes and turnover in short form', () => {
  assert.equal(formatCompact(1488418641.08, 'en-GB'), '1.49bn');
  assert.equal(formatCompact(7734004, 'de-DE'), '7,73\u00a0Mio.');
  assert.equal(formatCompact(812, 'en-GB'), '812');
});

test('time of a quote in the given time zone', () => {
  assert.equal(formatTime('2026-11-30T16:50:00Z', 'de-DE', 'Europe/Berlin'), '17:50');
  assert.equal(formatTime(null, 'de-DE'), '–');
});

test('trend of a change', () => {
  assert.equal(trend(-67.56), 'down');
  assert.equal(trend(0.01), 'up');
  assert.equal(trend(0), 'flat');
  assert.equal(trend(null), 'flat');
});

test('sorting constituents by number or name, missing values last', () => {
  const { items } = fixture('index-DE0008469008-constituents.json');
  assert.deepEqual(sortItems(items, 'turnover', 'desc').map((i) => i.wkn), ['716460', '723610', '840400', 'BASF11', '581005']);
  assert.deepEqual(sortItems(items, 'changePercent', 'asc').map((i) => i.wkn).slice(0, 2), ['716460', 'BASF11']);
  assert.deepEqual(sortItems(items, 'name', 'asc', 'de-DE').map((i) => i.name)[0], 'Allianz SE');
  const withGap = [{ v: 2 }, { v: null }, { v: 5 }];
  assert.deepEqual(sortItems(withGap, 'v', 'asc').map((i) => i.v), [2, 5, null]);
  assert.deepEqual(sortItems(withGap, 'v', 'desc').map((i) => i.v), [5, 2, null]);
  assert.notEqual(sortItems(items, 'name'), items, 'returns a new array');
});

function fakeClock() {
  let now = 0;
  let timers = [];
  const listeners = {};
  const doc = {
    visibilityState: 'visible',
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: (type) => { delete listeners[type]; },
  };
  return {
    doc,
    now: () => now,
    setTimer: (fn, ms) => { const id = { fn, at: now + ms }; timers.push(id); return id; },
    clearTimer: (id) => { timers = timers.filter((x) => x !== id); },
    advance(ms) {
      now += ms;
      const due = timers.filter((x) => x.at <= now);
      timers = timers.filter((x) => x.at > now);
      due.forEach((x) => x.fn());
    },
    setVisible(visible) {
      doc.visibilityState = visible ? 'visible' : 'hidden';
      listeners.visibilitychange?.();
    },
    pending: () => timers.length,
  };
}

test('polls on the interval only while the tab is visible', () => {
  const clock = fakeClock();
  let runs = 0;
  const stop = pollWhileVisible(() => { runs += 1; }, 30000, clock);
  clock.advance(29999);
  assert.equal(runs, 0);
  clock.advance(1);
  assert.equal(runs, 1);
  clock.setVisible(false);
  assert.equal(clock.pending(), 0, 'no timer while hidden');
  clock.advance(120000);
  assert.equal(runs, 1);
  clock.setVisible(true);
  assert.equal(runs, 2, 'stale data refreshes as soon as the tab is back');
  clock.advance(30000);
  assert.equal(runs, 3);
  stop();
  clock.advance(90000);
  assert.equal(runs, 3, 'stopped');
});

test('coming back early waits only for the rest of the interval', () => {
  const clock = fakeClock();
  let runs = 0;
  pollWhileVisible(() => { runs += 1; }, 60000, clock);
  clock.advance(20000);
  clock.setVisible(false);
  clock.advance(10000);
  clock.setVisible(true);
  assert.equal(runs, 0);
  clock.advance(29999);
  assert.equal(runs, 0);
  clock.advance(1);
  assert.equal(runs, 1);
});

test('futures expiry month as short month and year', () => {
  assert.equal(formatMonth('2026-12', 'de-DE'), 'Dez. 2026');
  assert.equal(formatMonth('2027-03', 'en-GB'), 'Mar 2027');
  assert.equal(formatMonth('', 'en-GB'), '–');
  assert.equal(formatMonth('2027-03-19', 'en-GB'), 'Mar 2027');
});

test('futures fixture rows format without throwing on missing quotes', () => {
  const { expiries } = fixture('eurex-futures-FDAX.json');
  const last = expiries.at(-1);
  assert.equal(formatNumber(last.bid, 'en-GB', 0), '–');
  assert.equal(formatSigned(last.change, 'en-GB'), '–');
  assert.equal(trend(last.change), 'flat');
});
