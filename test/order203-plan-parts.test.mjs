/* order 203: the parts around the circulars plan. The lists link our copy of a circular where
   there is one (/api/news `link`, the list block and RSS use it), www for the rest; a plan can name
   the minutes it runs at (the circulars at 4, 19, 34, 49: never with plan 9600 at 11, 26, 41, 56);
   the change feed and search know a circular copy, also the German one; search shows it under the
   circular's date; the readiness line counts it. Invented paths. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemLink } from '../tools/workers/dbg-edge/src/api/news.js';
import { planRows, pickPlans } from '../tools/workers/dbg-edge/src/plans.js';
import { changeType, CHANGE_TYPES } from '../tools/workers/dbg-edge/src/changes.js';
import { circularPath as searchCircularPath, prepare } from '../blocks/site-search/search.js';
import { withAnnouncementDates } from '../tools/workers/dbg-edge/src/api/search-index.js';
import { circularPlanVerdict } from '../tools/smoke/checks.mjs';

const EN = 'https://www.eurex.com/ex-en/find/circulars/circular-1';

test('itemLink: a circular with our copy links it, one without links www; other sources keep www even with a copy', () => {
  assert.equal(itemLink({ source: 'eurex-circulars', url: EN, showcaseUrl: 'https://eurex.goeslive.today/ex-en/find/circulars/circular-1' }), 'https://eurex.goeslive.today/ex-en/find/circulars/circular-1');
  assert.equal(itemLink({ source: 'eurex-circulars', url: EN, showcaseUrl: null }), EN);
  assert.equal(itemLink({ source: 'dbg-press', url: 'https://www.deutsche-boerse.com/x-1', showcaseUrl: 'https://deutsche-boerse.goeslive.today/x-1' }), 'https://www.deutsche-boerse.com/x-1');
  assert.equal(itemLink({ source: 'feeds', url: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/x', showcaseUrl: 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/x' }), 'https://deutsche-boerse.goeslive.today/dbg-de/feeds/x');
});

test('planRows: the minutes column (minutes of the hour the plan may start at); anything else an error', () => {
  const row = (minutes) => planRows({
    data: [{
      plan: 'Circulars', number: '9610', connector: 'eurex-circulars', target: 'circular-pages', source: 'https://www.eurex.com/ex-en/find/circulars', every: '15m', active: 'no', minutes,
    }],
  })[0];
  assert.deepEqual(row('4, 19, 34, 49').minutes, [4, 19, 34, 49]);
  assert.equal(row('').minutes, undefined);
  assert.match(row('4, 61').error, /minutes must be minutes of the hour/);
  assert.match(row('soon').error, /minutes must be minutes of the hour/);
});

test('pickPlans: a plan with minutes starts only at one of them, and not twice within one of its intervals', () => {
  const plan = {
    plan: 'Circulars', number: 9610, feed: 'connector', active: true, everyMs: 15 * 60000, minutes: [4, 19, 34, 49],
  };
  const at = (hhmm) => Date.parse(`2026-12-04T${hhmm}:00Z`);
  const last = (iso) => new Map([['Circulars', { plan: 'Circulars', at: iso, ok: 1 }]]);
  assert.equal(pickPlans([plan], new Map(), at('10:11')).run.length, 0, 'never ran, but not its minute');
  assert.equal(pickPlans([plan], new Map(), at('10:04')).run.length, 1);
  assert.equal(pickPlans([plan], last('2026-12-04T10:04:00Z'), at('10:11')).run.length, 0, 'plan 9600\'s minute');
  assert.equal(pickPlans([plan], last('2026-12-04T10:04:00Z'), at('10:19')).run.length, 1);
  assert.equal(pickPlans([plan], last('2026-12-04T10:19:30Z'), at('10:19')).run.length, 0, 'not twice in one minute');
  // a run that ended late (a minute after its start minute) does not skip the next one
  assert.equal(pickPlans([plan], last('2026-12-04T10:05:10Z'), at('10:19')).run.length, 1);
  // without minutes, as before
  const plain = { ...plan, minutes: undefined };
  assert.equal(pickPlans([plain], new Map(), at('10:11')).run.length, 1);
});

test('changeType: a circular copy of Eurex (EN and DE) is type circular; CHANGE_TYPES has it', () => {
  assert.equal(changeType({ brand: 'eurex', path: '/ex-en/find/circulars/circular-1' }), 'circular');
  assert.equal(changeType({ brand: 'eurex', path: '/ex-de/ressourcen/rundschreiben/circular-2' }), 'circular');
  assert.equal(changeType({ brand: 'eurex', path: '/ex-en/find/circulars' }), 'page');
  assert.equal(changeType({ brand: 'dbg', path: '/ex-en/find/circulars/circular-1' }), 'page');
  assert.ok(CHANGE_TYPES.includes('circular'));
});

test('search: a German circular (under the Rundschreiben list) is type circular as the English ones are', () => {
  assert.equal(searchCircularPath('/ex-de/ressourcen/rundschreiben/circular-5799388'), true);
  assert.equal(searchCircularPath('/ex-de/ressourcen/rundschreiben'), false);
  const [de] = prepare([{
    brand: 'eurex', path: '/ex-de/ressourcen/rundschreiben/circular-5799388', title: 'T', type: 'page', lang: 'de',
  }]);
  assert.equal(de.type, 'circular');
});

test('withAnnouncementDates: a Eurex circular copy under its own date as the IR copies are', () => {
  const rows = [{ brand: 'eurex', path: '/ex-en/find/circulars/circular-1', lastModified: 5 }, { brand: 'eurex', path: '/ex-en/find/x', lastModified: 5 }];
  const out = withAnnouncementDates(rows, new Map(), new Map([['/ex-en/find/circulars/circular-1', '2026-11-30']]));
  assert.deepEqual(out.map((r) => r.lastModified), [Date.parse('2026-11-30T12:00:00Z') / 1000, 5]);
});

test('circularPlanVerdict: the readiness line counts the circulars (copied / left / failed), warns while some are left, the pilot, a stop', () => {
  const now = Date.parse('2026-12-04T10:10:00Z');
  const base = {
    at: '2026-12-04T10:04:30Z', ok: true, total: 218, copied: 24, exists: 1, failed: 0, left: 193, limit: 25,
  };
  const v = circularPlanVerdict(base, now);
  assert.equal(v.status, 'WARN');
  assert.match(v.detail, /circulars: 24 of 218 copied, 1 already a page of the site, 193 left \(pilot: at most 25\); last run 6 min ago/);
  const done = circularPlanVerdict({ ...base, copied: 215, failed: 2, left: 0, limit: null }, now);
  assert.equal(done.status, 'OK');
  assert.match(done.detail, /215 of 218 copied, 1 already a page of the site, 2 failed/);
  assert.equal(circularPlanVerdict({ ...base, ok: false, stopped: 'www answered 429' }, now).status, 'FAIL');
  assert.equal(circularPlanVerdict(null, now).status, 'WARN', 'not run yet');
  assert.match(circularPlanVerdict(null, now).detail, /not run yet/);
});
