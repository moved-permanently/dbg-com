/* order 190: www shows its IR sign-up teaser ("Unser Anmeldeservice" / "Our Sign-up Service") at
   the top of the footer of every IR announcement detail (434 px at 1280, about 500 at 390); our IR
   pages and the hand-imported notice carry it as a teaser block at the end of the page, the plan's
   copies did not. A copy now ends with it, in the form most IR pages of the site have it (the
   picture from the site's media, the link to our sign-up page), and a copy written before gets it
   from its stored document without reading www again. Texts invented ("Testdaten"). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  announcementPage, signupTeaser, withSignupTeaser, refreshTodo,
} from '../tools/workers/dbg-edge/src/import/announcements.js';
import { planRows } from '../tools/workers/dbg-edge/src/plans.js';

const AD = '/dbg-de/investor-relations/mitteilungen-und-services/ad-hoc-meldungen';
const AD_EN = '/dbg-en/investor-relations/announcements-and-services/ad-hoc-announcements';
const DETAIL = `<html><h1 class="dbg-page-title">Testdaten AG: Mitteilung</h1><div class="topline"><p class="date">Erschienen am: 17.09.2026</p></div>
<div class="detailText"><p>Testdaten AG hat etwas mitgeteilt.</p></div></html>`;
const MEDIA = 'https://main--dbg-com--moved-permanently.aem.live/media_1a5def5d227ff85b150bdc1444ef6e5f2fc036856.png';

test('signupTeaser: the IR sign-up teaser block per language, as the IR pages of the site have it', () => {
  const de = signupTeaser('de');
  assert.match(de, /^<div class="teaser"><div><div><picture><img src="[^"]+" alt=""><\/picture><\/div><div>/);
  assert.ok(de.includes(`<img src="${MEDIA}" alt="">`), 'the picture from the site\'s media, absolute (the overlay page has no media of its own)');
  assert.match(de, /<h2>Unser Anmeldeservice<\/h2><ul><li>Investor-Relations-Updates direkt in Ihr Postfach<\/li><li>Einfache und kostenlose Registrierung<\/li><li>Monatliche Handelsstatistiken und wichtige Kennzahlen<\/li><\/ul>/);
  assert.match(de, /<p><strong><a href="\/dbg-de\/investor-relations\/mitteilungen-und-services\/sign-up-service">JETZT ANMELDEN<\/a><\/strong><\/p>/);
  const en = signupTeaser('en');
  assert.match(en, /<h2>Our Sign-up Service<\/h2><ul><li>Receive Investor Relations updates delivered directly to your inbox<\/li><li>Quick and free registration<\/li><li>Monthly trade statistics and key business figures<\/li><\/ul>/);
  assert.match(en, /<a href="\/dbg-en\/investor-relations\/announcements-and-services\/sign-up-service">SIGN ME UP<\/a>/);
});

test('announcementPage: the copy ends with the sign-up teaser in a section of its own, after the text and its metadata', () => {
  const de = announcementPage({ item: { url: `https://www.deutsche-boerse.com${AD}/Testdaten-AG-Mitteilung-5570386` }, html: DETAIL }).html;
  const sections = de.split('\n').filter((l) => l.startsWith('<div>'));
  assert.equal(sections.length, 3, 'breadcrumb, text, teaser');
  assert.equal(sections[2], `<div>${signupTeaser('de')}</div>`);
  assert.ok(de.indexOf('class="metadata"') < de.indexOf('class="teaser"'));
  const en = announcementPage({ item: { url: `https://www.deutsche-boerse.com${AD_EN}/Testdaten-AG-Notice-5570388` }, html: DETAIL }).html;
  assert.ok(en.includes(`<div>${signupTeaser('en')}</div>\n</main>`));
});

test('withSignupTeaser: a stored copy without the teaser gets it as its last section; one with it, or a document without main, stays as it is', () => {
  const old = '<!DOCTYPE html>\n<html><head><title>T</title></head><body><header></header><main>\n<div>a</div>\n<div>b</div>\n</main><footer></footer></body></html>';
  const now = withSignupTeaser(old, 'de');
  assert.equal(now, old.replace('</main>', `<div>${signupTeaser('de')}</div>\n</main>`));
  assert.equal(withSignupTeaser(now, 'de'), now, 'once');
  assert.ok(withSignupTeaser(old, 'en').includes('Our Sign-up Service'));
  assert.equal(withSignupTeaser('<html><body>x</body></html>', 'de'), '<html><body>x</body></html>');
  // what announcementPage writes today is what a refreshed old copy looks like
  const page = announcementPage({ item: { url: `https://www.deutsche-boerse.com${AD}/Testdaten-AG-Mitteilung-5570386` }, html: DETAIL, now: new Date('2026-12-03T08:00:00Z') }).html;
  const before = page.replace(`<div>${signupTeaser('de')}</div>\n`, '');
  assert.notEqual(before, page);
  assert.equal(withSignupTeaser(before, 'de'), page);
});

test('refreshTodo: the copies of the older page version whose text is current, the sitemap items first, then the list items, each newest first by www id; at most perRun, the cap counts every copy ever refreshed', () => {
  const r = (id, extra = {}) => ({
    path: `${AD}/t-${id}`, lang: 'de', state: 'copied', version: 2, origin: 'list', refreshed: null, ...extra,
  });
  const rows = [
    r(10), r(30), r(20, { origin: 'sitemap' }), r(5, { origin: 'sitemap' }),
    r(40, { version: 3 }), // copied by this version: has it
    r(50, { version: 3, refreshed: '2026-12-03T20:00:00Z' }), // refreshed
    r(60, { version: 1 }), // older text: copied from www again, not refreshed
    r(70, { state: 'released' }), r(80, { state: 'exists' }), r(90, { state: 'gone', origin: 'sitemap' }),
  ];
  const t = refreshTodo(rows, { from: 2, to: 3, perRun: 3 });
  assert.deepEqual(t.take.map((x) => x.path.split('-').pop()), ['20', '5', '30']);
  assert.deepEqual([t.total, t.refreshed, t.left], [5, 1, 4]);
  assert.deepEqual(refreshTodo(rows, { from: 2, to: 3, perRun: 50, cap: 3 }).take.map((x) => x.path.split('-').pop()), ['20', '5'], 'one refreshed, two more');
  assert.deepEqual(refreshTodo(rows, { from: 2, to: 3, perRun: 50, cap: 1 }).take, []);
  assert.equal(refreshTodo(rows, { from: 2, to: 3, perRun: 50 }).take.length, 4);
});

test('planRows: the refresh column of a connector row: empty is off, a number caps the refreshed copies (the pilot), all refreshes them all; anything else is an error', () => {
  const row = (refresh) => planRows({
    data: [{
      plan: 'IR', number: '9600', connector: 'www-announcements', target: 'announcement-pages', source: 'https://www.deutsche-boerse.com/dbg-de/investor-relations/mitteilungen-und-services', every: '15m', active: 'yes', refresh,
    }],
  })[0];
  assert.equal(row('').refresh, undefined);
  assert.equal(row('25').refresh, 25);
  assert.equal(row('all').refresh, 'all');
  assert.equal(row('alle').refresh, 'all');
  assert.match(row('maybe').error, /refresh must be empty, a number or all/);
});
