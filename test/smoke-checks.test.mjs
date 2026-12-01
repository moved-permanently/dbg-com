import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  quoteFreshness, rssCheck, forcedVariant, noindex, summarize, formatLine,
} from '../tools/smoke/checks.mjs';

const at = (iso) => new Date(iso);

test('quoteFreshness: during Eurex trading hours a 15-min delayed quote is fresh, an hour old one stale', () => {
  // Tuesday 1 Dec 2026, 10:00 in Frankfurt (09:00 UTC)
  const now = at('2026-12-01T09:00:00Z');
  assert.equal(quoteFreshness('2026-12-01T08:44:00Z', now).status, 'fresh');
  assert.equal(quoteFreshness('2026-12-01T08:44:00Z', now).open, true);
  assert.equal(quoteFreshness('2026-12-01T07:50:00Z', now).status, 'stale');
  assert.equal(quoteFreshness(null, now).status, 'missing');
  assert.equal(quoteFreshness('not a time', now).status, 'missing');
});

test('quoteFreshness: outside trading hours the last quote of the session counts (closed)', () => {
  // Tuesday 23:30 Frankfurt: trading ended at 22:00 (21:00 UTC)
  const evening = at('2026-12-01T22:30:00Z');
  const closed = quoteFreshness('2026-12-01T20:59:00Z', evening);
  assert.equal(closed.status, 'closed');
  assert.equal(closed.open, false);
  assert.equal(quoteFreshness('2026-11-30T20:59:00Z', evening).status, 'stale', 'from the day before');
  // Saturday: the last session was Friday until 22:00
  const saturday = at('2026-12-05T12:00:00Z');
  assert.equal(quoteFreshness('2026-12-04T20:58:00Z', saturday).status, 'closed');
  assert.equal(quoteFreshness('2026-12-03T20:58:00Z', saturday).status, 'stale');
  // Monday 00:30 Frankfurt, before the 01:10 open: Friday's close still counts
  assert.equal(quoteFreshness('2026-12-04T20:58:00Z', at('2026-12-06T23:30:00Z')).status, 'closed');
});

test('quoteFreshness: Eurex holidays (24, 25, 31 Dec) have no session', () => {
  // Friday 25 Dec 2026 noon: the last session was Wednesday 23 Dec (24 Dec is a holiday)
  const christmas = at('2026-12-25T11:00:00Z');
  const r = quoteFreshness('2026-12-23T20:59:00Z', christmas);
  assert.equal(r.open, false);
  assert.equal(r.status, 'closed');
  // summer time: 22:00 Frankfurt is 20:00 UTC
  assert.equal(quoteFreshness('2027-06-01T19:59:00Z', at('2027-06-01T21:00:00Z')).status, 'closed');
  assert.equal(quoteFreshness('2027-06-01T09:50:00Z', at('2027-06-01T10:00:00Z')).status, 'fresh');
});

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>News</title><link>https://x.test/</link><description>d</description>
<item><title>A &amp; B</title><link>https://x.test/a</link><pubDate>Mon, 30 Nov 2026 17:00:00 GMT</pubDate></item>
<item><title><![CDATA[C < D]]></title><guid>https://x.test/c</guid><pubDate>Mon, 30 Nov 2026 23:00:00 +0100</pubDate></item>
</channel></rss>`;

test('rssCheck: a valid RSS 2.0 feed with items', () => {
  const r = rssCheck(RSS);
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
  assert.equal(r.items, 2);
});

test('rssCheck: broken XML, a missing channel title, items without link and a bad date are named', () => {
  assert.equal(rssCheck('<rss version="2.0"><channel><title>x</title></rss>').ok, false, 'unclosed channel');
  assert.match(rssCheck('<rss version="2.0"><channel><title>a & b</title></channel></rss>').problems.join(), /entity|&/);
  assert.match(rssCheck('<rss version="2.0"><channel><link>l</link></channel></rss>').problems.join(), /title/);
  const noLink = rssCheck('<rss version="2.0"><channel><title>t</title><link>l</link><item><title>x</title></item></channel></rss>');
  assert.match(noLink.problems.join(), /link/);
  const badDate = rssCheck('<rss version="2.0"><channel><title>t</title><link>l</link><item><title>x</title><link>l</link><pubDate>yesterday</pubDate></item></channel></rss>');
  assert.match(badDate.problems.join(), /pubDate/);
  assert.equal(rssCheck('<html><body>Fehler</body></html>').ok, false);
  assert.equal(rssCheck('').ok, false);
});

const AB = { experiment: 'AB-Test Lead-Teaser', 'experiment-variants': '/dbg-de/demo/ab-test-variante-b', 'experiment-split': '50' };
const AUD = {
  'audience-wiederkehrend': '/dbg-de/demo/zielgruppen-variante-wiederkehrend',
  'audience-smartphone': 'https://deutsche-boerse.goeslive.today/dbg-de/demo/zielgruppen-variante-smartphone',
};

test('forcedVariant: the variant document the experimentation plugin shows for ?experiment and ?audience', () => {
  assert.deepEqual(forcedVariant(AB, '?experiment=ab-test-lead-teaser/challenger-1'),
    { kind: 'experiment', id: 'ab-test-lead-teaser', name: 'challenger-1', path: '/dbg-de/demo/ab-test-variante-b' });
  assert.deepEqual(forcedVariant(AB, '?experiment=ab-test-lead-teaser/control'),
    { kind: 'experiment', id: 'ab-test-lead-teaser', name: 'control', path: null });
  assert.equal(forcedVariant(AB, '?experiment=other-test/challenger-1').error, 'no such experiment');
  assert.equal(forcedVariant(AB, '?experiment=ab-test-lead-teaser/challenger-2').error, 'no such variant');
  assert.deepEqual(forcedVariant(AUD, '?audience=smartphone'),
    { kind: 'audience', id: 'smartphone', name: 'smartphone', path: '/dbg-de/demo/zielgruppen-variante-smartphone' });
  assert.deepEqual(forcedVariant(AUD, '?audience=Wiederkehrend'),
    { kind: 'audience', id: 'wiederkehrend', name: 'wiederkehrend', path: '/dbg-de/demo/zielgruppen-variante-wiederkehrend' });
  assert.equal(forcedVariant(AUD, '?audience=erstbesuch').path, null, 'an audience without a variant shows the page itself');
  assert.equal(forcedVariant(AB, '').kind, null);
});

test('noindex: from the X-Robots-Tag header or the robots meta tag', () => {
  assert.equal(noindex(new Headers({ 'x-robots-tag': 'noindex, nofollow' }), ''), true);
  assert.equal(noindex(new Headers(), '<head><meta name="robots" content="noindex, nofollow"></head>'), true);
  assert.equal(noindex(new Headers(), '<head><meta content="NOINDEX" name="robots"></head>'), true);
  assert.equal(noindex(new Headers({ 'x-robots-tag': 'all' }), '<meta name="robots" content="index">'), false);
});

test('summarize and formatLine: one line per check, exit code 1 on any FAIL', () => {
  const results = [
    { status: 'OK', name: 'Group DE home', ms: 212, detail: '200' },
    { status: 'WARN', name: 'FGBL quotes', ms: 95, detail: 'stale: 61 min old' },
  ];
  assert.equal(formatLine(results[0]), 'OK    Group DE home  (212 ms)  200');
  assert.deepEqual(summarize(results), { ok: 1, warn: 1, fail: 0, total: 2, exitCode: 0 });
  assert.equal(summarize([...results, { status: 'FAIL', name: 'x', ms: 1 }]).exitCode, 1);
});
