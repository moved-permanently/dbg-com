import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarDate, calendarRows } from '../tools/importer/lib/calendar.js';

test('calendarDate: the local date and time the source states; midnight is a date only', () => {
  assert.equal(calendarDate('2027-10-27T14:00:00.000+02'), '27.10.2027 14:00');
  assert.equal(calendarDate('2025-06-11T00:00:00.000+02'), '11.06.2025');
  assert.equal(calendarDate('2010-02-17T10:00:00.000+01'), '17.02.2010 10:00');
  assert.equal(calendarDate(''), '');
  assert.equal(calendarDate('soon'), '');
});

const EVENTS = [
  {
    selfLink: { title: 'Bilanzpressekonferenz 2023', url: 'https://www.deutsche-boerse.com/dbg-de/x-3400558' },
    startDateTime: '2023-02-09T10:00:00.000+01',
    endDateTime: '2023-02-09T10:00:00.000+01',
    description: 'Bilanzpressekonferenz 2023',
    downloadLinks: [{ title: 'Präsentation', url: 'https://www.deutsche-boerse.com/resource/blob/1/a/data/p.pdf' }],
    externalLinks: [{ title: '', url: 'https://www.deutsche-boerse.com/elsewhere' }],
    icsData: { icsTitle: 'Deutsche Börse - Bilanzpressekonferenz 2023', icsDescription: null },
  },
  {
    startDateTime: '2027-10-27T14:00:00.000+02',
    endDateTime: '2027-10-27T15:00:00.000+02',
    description: 'Analysten- und Investorenkonferenz Q3/2027',
    downloadLinks: [],
    externalLinks: [{ title: 'Webcast', url: 'https://example.com/webcast' }],
    icsData: { icsTitle: 'Deutsche Börse Group - Q3/2027', icsDescription: 'Bitte anmelden.' },
  },
  { startDateTime: 'bad', description: 'no date' },
];

test('calendarRows: newest first; end only when it differs; event page, downloads, ics lines', () => {
  const rows = calendarRows(EVENTS, 'Weitere Informationen');
  assert.deepEqual(rows.map((r) => r.start), ['27.10.2027 14:00', '09.02.2023 10:00']);
  assert.deepEqual(rows[0], {
    start: '27.10.2027 14:00',
    end: '27.10.2027 15:00',
    title: 'Analysten- und Investorenkonferenz Q3/2027',
    more: null,
    downloads: [{ title: 'Webcast', href: 'https://example.com/webcast' }],
    ics: ['Deutsche Börse Group - Q3/2027', 'Bitte anmelden.'],
  });
  assert.deepEqual(rows[1], {
    start: '09.02.2023 10:00',
    end: '',
    title: 'Bilanzpressekonferenz 2023',
    more: { label: 'Weitere Informationen', href: 'https://www.deutsche-boerse.com/dbg-de/x-3400558' },
    downloads: [{ title: 'Präsentation', href: 'https://www.deutsche-boerse.com/resource/blob/1/a/data/p.pdf' }],
    ics: ['Deutsche Börse - Bilanzpressekonferenz 2023'],
  });
  assert.deepEqual(calendarRows(undefined, 'x'), []);
  const same = calendarRows([{ startDateTime: '2027-05-13T00:00:00.000+02', description: 'Hauptversammlung 2027', icsData: { icsTitle: 'Hauptversammlung 2027', icsDescription: null } }], 'x');
  assert.deepEqual(same[0].ics, [], 'no calendar file lines when they only repeat the title');
});
