import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarLabels } from '../blocks/financial-calendar/labels.js';

test('calendarLabels: German by default, as the block always was', () => {
  const de = calendarLabels('de');
  assert.deepEqual(
    [de.i18n.month, de.i18n.quarter, de.i18n.year, de.i18n.events, de.i18n.date, de.i18n.title],
    ['Monat', 'Quartal', 'Jahr', 'Veranstaltungen', 'Datum', 'Titel'],
  );
  assert.equal(de.months[0], 'Januar');
  assert.equal(de.months[2], 'März');
  assert.deepEqual(de.weekdays[0], ['Mo', 'Montag']);
  assert.deepEqual(de.weekdays[6], ['So', 'Sonntag']);
  assert.equal(de.dayLabel(new Date(2025, 11, 29)), '29. Dezember 2025');
  assert.equal(calendarLabels('').months[0], 'Januar');
  assert.equal(calendarLabels('fr').i18n.month, 'Monat');
});

test('calendarLabels: English on English pages, worded as on www (financial-calendar)', () => {
  const en = calendarLabels('en');
  assert.deepEqual(
    [en.i18n.month, en.i18n.quarter, en.i18n.year, en.i18n.events, en.i18n.date, en.i18n.title],
    ['Month', 'Quarter', 'Year', 'Events', 'Date', 'Title'],
  );
  assert.deepEqual(en.months, ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December']);
  assert.deepEqual(en.weekdays.map(([s]) => s), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.deepEqual(en.weekdays[0], ['Mon', 'Monday']);
  assert.equal(en.dayLabel(new Date(2025, 11, 29)), 'December 29, 2025');
  assert.equal(calendarLabels('en-GB').months[0], 'January');
});

test('calendarLabels: the save-the-date and download labels and the short months stay as they were', () => {
  ['de', 'en'].forEach((lang) => {
    const l = calendarLabels(lang);
    assert.equal(l.i18n.saveTheDate, 'Save the date');
    assert.equal(l.i18n.download, 'PDF Download');
    assert.equal(l.monthsShort[8], 'Sept');
  });
});
