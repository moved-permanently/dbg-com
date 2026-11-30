/*
 * The financial calendar of www (app02-calendar-app, JSON in the page) as the rows of the block
 * financial-calendar. Unit tests: test/importer-calendar.test.mjs.
 */

/** "dd.MM.yyyy HH:mm" in the local time the source states; midnight is a date only */
export function calendarDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso || ''));
  if (!m) return '';
  const date = `${m[3]}.${m[2]}.${m[1]}`;
  return m[4] === '00' && m[5] === '00' ? date : `${date} ${m[4]}:${m[5]}`;
}

/** rows { start, end, title, more, downloads, ics } newest first; `more` labels the event page */
export function calendarRows(events, moreLabel) {
  return (events || [])
    .filter((e) => e && calendarDate(e.startDateTime))
    .sort((a, b) => String(b.startDateTime).localeCompare(String(a.startDateTime)))
    .map((e) => {
      const start = calendarDate(e.startDateTime);
      const end = calendarDate(e.endDateTime);
      const links = [...(e.downloadLinks || []), ...(e.externalLinks || [])]
        .filter((l) => l && l.url && String(l.title || '').trim())
        .map((l) => ({ title: l.title.trim(), href: l.url }));
      const ics = [e.icsData?.icsTitle, e.icsData?.icsDescription]
        .filter((x) => x && String(x).trim());
      // a calendar file that only repeats the title adds nothing (the German pages leave it out)
      if (ics.length === 1 && ics[0].trim() === String(e.description || '').trim()) ics.length = 0;
      return {
        start,
        end: end && end !== start ? end : '',
        title: e.description || '',
        more: e.selfLink?.url ? { label: moreLabel, href: e.selfLink.url } : null,
        downloads: links,
        ics,
      };
    });
}
