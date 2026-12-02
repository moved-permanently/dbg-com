import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventLine } from '../blocks/info-box/event.js';

// order 146: www's event box (xetra-event-info: Hauptversammlung 2008 / AGM 2008) shows its date,
// time and place each with an icon (calendar, clock, location). The block gets the lines as text;
// eventLine tells which icon a line takes.
test('eventLine: dates as the German and English pages write them', () => {
  ['21 Mai 2008', 'May 21, 2008', '21 May 2008', '21.05.2008', '21. Mai 2008'].forEach((t) => assert.equal(eventLine(t), 'date', t));
});

test('eventLine: times with their zone', () => {
  ['10:00 MESZ', '10:00 AM CEST', '9:30', '10.00 Uhr'].forEach((t) => assert.equal(eventLine(t), 'time', t));
});

test('eventLine: anything else is the place', () => {
  ['Frankfurt', 'Jahrhunderthalle Frankfurt, Pfaffenwiese 301', 'Online'].forEach((t) => assert.equal(eventLine(t), 'place', t));
});

test('eventLine: an empty line has no icon', () => {
  assert.equal(eventLine(''), '');
  assert.equal(eventLine('  '), '');
  assert.equal(eventLine(), '');
});
