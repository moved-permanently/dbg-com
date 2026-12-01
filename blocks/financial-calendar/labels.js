/**
 * financial-calendar texts in the page language (order 94): German as the block always had them,
 * English on English pages as on www (Month/Quarter/Year, Mon…Sun, "December 29, 2025").
 * The save-the-date and download labels and the short list months are the same in both.
 * Unit tests: test/financial-calendar-labels.test.mjs.
 */

const SHARED = { saveTheDate: 'Save the date', download: 'PDF Download' };
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct',
  'Nov', 'Dec'];

const DE = {
  i18n: {
    month: 'Monat', quarter: 'Quartal', year: 'Jahr', events: 'Veranstaltungen', date: 'Datum', title: 'Titel', ...SHARED,
  },
  months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September',
    'Oktober', 'November', 'Dezember'],
  weekdays: [['Mo', 'Montag'], ['Di', 'Dienstag'], ['Mi', 'Mittwoch'], ['Do', 'Donnerstag'],
    ['Fr', 'Freitag'], ['Sa', 'Samstag'], ['So', 'Sonntag']],
  day: (d, months) => `${d.getDate()}. ${months[d.getMonth()]} ${d.getFullYear()}`,
};

const EN = {
  i18n: {
    month: 'Month', quarter: 'Quarter', year: 'Year', events: 'Events', date: 'Date', title: 'Title', ...SHARED,
  },
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
    'October', 'November', 'December'],
  weekdays: [['Mon', 'Monday'], ['Tue', 'Tuesday'], ['Wed', 'Wednesday'], ['Thu', 'Thursday'],
    ['Fri', 'Friday'], ['Sat', 'Saturday'], ['Sun', 'Sunday']],
  day: (d, months) => `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`,
};

/** The calendar's texts for a page language (German unless the page is English). */
export function calendarLabels(lang) {
  const set = /^en\b/i.test(String(lang || '')) ? EN : DE;
  return {
    i18n: set.i18n,
    months: set.months,
    monthsShort: MONTHS_SHORT,
    weekdays: set.weekdays,
    dayLabel: (d) => set.day(d, set.months),
  };
}

export default calendarLabels;
