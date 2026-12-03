/* order 173: FBEU (Euro-EU Bond Futures) is a thin market. On 3 Dec 2026 at 09:57 CET www's own
   order book fragment still said @LastUpdated 2026-12-02T17:26:29 (fresh from its CDN, 46 s old),
   with the same rows as our copy: no order had changed since the evening before, so the readiness
   check's warning "983 min old, market open" was www's state, not ours. A thin product's quote from
   today or the last session, with the market open, now says so; an older one still warns, and the
   liquid products (FDAX, FESX, FGBL) warn as before. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quoteFreshness, EUREX_THIN } from '../tools/smoke/checks.mjs';

const at = (iso) => new Date(iso);

test('EUREX_THIN: FBEU only', () => {
  assert.deepEqual([...EUREX_THIN], ['FBEU']);
});

test('quoteFreshness FBEU, open at 09:48 CET with the last change at 17:26 the day before: unchanged, since when, why', () => {
  const f = quoteFreshness('2026-12-02T16:26:29Z', at('2026-12-03T08:48:00Z'), { product: 'FBEU' });
  assert.deepEqual([f.status, f.open, f.ageMinutes], ['unchanged', true, 982]);
  assert.equal(f.since, '2 Dec, 17:26 CET');
  assert.match(f.rule, /thin market: www's order book changes only when an order changes/);
});

test('quoteFreshness FBEU, open: a quote from earlier today is unchanged too; one from before the last session is stale', () => {
  assert.equal(quoteFreshness('2026-12-03T08:10:00Z', at('2026-12-03T11:00:00Z'), { product: 'FBEU' }).status, 'unchanged', '09:10 CET, 2:50 h later');
  assert.equal(quoteFreshness('2026-12-03T11:30:00Z', at('2026-12-03T11:40:00Z'), { product: 'FBEU' }).status, 'fresh');
  assert.equal(quoteFreshness('2026-12-01T16:26:29Z', at('2026-12-03T08:48:00Z'), { product: 'FBEU' }).status, 'stale', 'from the session of 1 Dec');
  // on a Monday the last session is Friday's
  assert.equal(quoteFreshness('2026-12-04T15:00:00Z', at('2026-12-07T09:00:00Z'), { product: 'FBEU' }).status, 'unchanged');
});

test('quoteFreshness: a liquid product\'s quote from the day before, market open, still warns', () => {
  assert.equal(quoteFreshness('2026-12-02T16:26:29Z', at('2026-12-03T08:48:00Z'), { product: 'FDAX' }).status, 'stale');
  assert.equal(quoteFreshness('2026-12-02T16:26:29Z', at('2026-12-03T08:48:00Z'), { product: 'FGBL' }).status, 'stale');
});
