/* order 164: the Eurex quote freshness at night. FDAX, FESX and FGBL trade 01:10-22:00 CET, FBEU 08:00-19:00 (www.eurex.com product pages, 3 Dec 2026). www's delayed order book only moves when an order changes: before the European open (01:10-08:00) it was 15-24 minutes old on 3 Dec at 03:00-03:20, once 42; during the day about 15. A closed market's last quote may be from anywhere in the last session (FBEU's book last changed at 17:26, the close is 19:00). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quoteFreshness, EUREX_SESSIONS } from '../tools/smoke/checks.mjs';

const at = (iso) => new Date(iso);
const minutesBefore = (now, m) => new Date(now.getTime() - m * 60000).toISOString();

test('EUREX_SESSIONS: the hours of the products whose quotes the site shows', () => {
  assert.deepEqual(EUREX_SESSIONS.FDAX, { open: '01:10', close: '22:00', day: '08:00' });
  assert.deepEqual(EUREX_SESSIONS.FESX, EUREX_SESSIONS.FDAX);
  assert.deepEqual(EUREX_SESSIONS.FGBL, EUREX_SESSIONS.FDAX);
  assert.deepEqual(EUREX_SESSIONS.FBEU, { open: '08:00', close: '19:00', day: '08:00' });
});

test('quoteFreshness before 08:00 CET (FESX, 03:00): up to 60 minutes old is fresh, with the reason; 70 is stale', () => {
  const night = at('2026-12-03T02:00:00Z'); // Thursday 03:00 in Frankfurt
  const f = quoteFreshness(minutesBefore(night, 42), night, { product: 'FESX' });
  assert.deepEqual([f.status, f.open, f.session, f.limitMinutes], ['fresh', true, 'early', 60]);
  assert.match(f.rule, /before 08:00 CET www's delayed order book changes only when an order changes/);
  assert.equal(quoteFreshness(minutesBefore(night, 70), night, { product: 'FESX' }).status, 'stale');
});

test('quoteFreshness in the day session (14:00): 35 minutes as before; 42 is stale', () => {
  const day = at('2026-12-03T13:00:00Z');
  const f = quoteFreshness(minutesBefore(day, 30), day, { product: 'FESX' });
  assert.deepEqual([f.status, f.session, f.limitMinutes], ['fresh', 'day', 35]);
  assert.equal(quoteFreshness(minutesBefore(day, 42), day, { product: 'FESX' }).status, 'stale');
  assert.equal(quoteFreshness(minutesBefore(day, 30), day).status, 'fresh', 'without a product: the FDAX hours');
});

test('quoteFreshness for FBEU (08:00-19:00): closed at 03:00 with the last change at 17:26 the day before; open at 10:00', () => {
  const night = at('2026-12-03T02:12:00Z');
  const f = quoteFreshness('2026-12-02T16:26:29Z', night, { product: 'FBEU' });
  assert.deepEqual([f.status, f.open], ['closed', false]);
  assert.equal(f.lastClose, '2026-12-02T18:00:00.000Z', '19:00 CET');
  assert.equal(quoteFreshness('2026-12-01T16:26:29Z', night, { product: 'FBEU' }).status, 'stale', 'from the session before');
  const morning = at('2026-12-03T09:00:00Z');
  assert.equal(quoteFreshness(minutesBefore(morning, 20), morning, { product: 'FBEU' }).status, 'fresh');
  assert.equal(quoteFreshness('2026-12-02T16:26:29Z', at('2026-12-03T07:05:00Z'), { product: 'FBEU' }).status, 'closed', 'just opened: the last session still counts');
});

test('quoteFreshness when closed: the last quote may come from anywhere in the last session, not only its end', () => {
  const evening = at('2026-12-03T22:30:00Z'); // Thursday 23:30
  assert.equal(quoteFreshness('2026-12-03T14:00:00Z', evening, { product: 'FESX' }).status, 'closed');
  assert.equal(quoteFreshness('2026-12-02T20:00:00Z', evening, { product: 'FESX' }).status, 'stale', 'the session before');
});
