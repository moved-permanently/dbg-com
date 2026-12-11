/**
 * Eurex trading days (order 209), for the futures figures' source rule and the showcase report:
 * Monday to Friday, without the exchange's holidays as the showcase counts them (New Year's Day,
 * Good Friday, Easter Monday, Labour Day, Christmas Eve, Christmas Day, Boxing Day, New Year's
 * Eve). A day counts as completed from 22:00 in Frankfurt (the end of the trading day the report
 * is printed after). Tests: test/trading-volumes.test.mjs.
 */

const iso = (d) => d.toISOString().slice(0, 10);

/** Easter Sunday of a year (UTC midnight), the Gregorian computus */
function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

/** whether a day ('YYYY-MM-DD') is a Eurex trading day */
export function isTradingDay(day) {
  const t = Date.parse(`${day}T00:00:00Z`);
  const wd = new Date(t).getUTCDay();
  if (wd === 0 || wd === 6) return false;
  const md = day.slice(5);
  if (['01-01', '05-01', '12-24', '12-25', '12-26', '12-31'].includes(md)) return false;
  const e = easter(Number(day.slice(0, 4)));
  return t !== e - 2 * 86400000 && t !== e + 86400000;
}

/** the date and hour in Frankfurt of a moment */
function berlin(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** the last trading day that is over (from 22:00 in Frankfurt) at `now`: 'YYYY-MM-DD' */
export function lastCompletedTradingDay(now = new Date()) {
  const { day, hour } = berlin(now);
  let t = Date.parse(`${day}T00:00:00Z`);
  if (!(hour >= 22 && isTradingDay(day))) t -= 86400000;
  while (!isTradingDay(iso(new Date(t)))) t -= 86400000;
  return iso(new Date(t));
}
