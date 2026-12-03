import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showcaseHref, retargetLinks } from '../tools/importer/lib/relink.js';

const EN = ['/dbg-en', '/dbg-en/media', '/dbg-en/investor-relations/financial-calendar'];

test('showcaseHref: a www /dbg-en link whose path is in the language map becomes the showcase path', () => {
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/media', EN), '/dbg-en/media');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/media/', EN), '/dbg-en/media', 'trailing slash');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en', EN), '/dbg-en');
  assert.equal(
    showcaseHref('https://www.deutsche-boerse.com/dbg-en/investor-relations/Financial-Calendar#q3', EN),
    '/dbg-en/investor-relations/financial-calendar#q3',
    'www paths are case-insensitive; the map path is written, hash and query kept',
  );
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/media?x=1&y=2', EN), '/dbg-en/media?x=1&y=2');
});

test('showcaseHref: everything else stays (null)', () => {
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/media/reg', EN), null, 'not in the map');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-de/media', EN), null, 'German');
  assert.equal(showcaseHref('https://www.eurex.com/dbg-en/media', EN), null, 'other host');
  assert.equal(showcaseHref('/dbg-en/media', EN), null, 'already local');
  assert.equal(showcaseHref('mailto:a@b.c', EN), null);
  assert.equal(showcaseHref('', EN), null);
});

test('showcaseHref: German www links map to the German showcase pages they are given (query index)', () => {
  const DE = ['/dbg-de', '/dbg-de/maerkte-services', '/dbg-de/investor-relations/finanzkalender'];
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-de/maerkte-services/', DE), '/dbg-de/maerkte-services');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-de', DE), '/dbg-de');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-de/media', DE), null, 'not in the index');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/media', DE), null, 'English link, German set');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/ex-en/x', ['/ex-en/x']), null, 'only the group site');
  const { changed } = retargetLinks('<a href="https://www.deutsche-boerse.com/dbg-de/investor-relations/finanzkalender">F</a>', DE);
  assert.equal(changed, 1);
});

test('retargetLinks: rewrites href attributes in DA HTML and counts them', () => {
  const html = '<p><a href="https://www.deutsche-boerse.com/dbg-en/media?a=1&amp;b=2">M</a> '
    + '<a href="https://www.deutsche-boerse.com/dbg-en/media/reg">R</a> '
    + '<a href="https://www.deutsche-boerse.com/dbg-en/">Home</a> '
    + 'https://www.deutsche-boerse.com/dbg-en/media</p>';
  const { html: out, changed } = retargetLinks(html, EN);
  assert.equal(out, '<p><a href="/dbg-en/media?a=1&amp;b=2">M</a> '
    + '<a href="https://www.deutsche-boerse.com/dbg-en/media/reg">R</a> '
    + '<a href="/dbg-en">Home</a> '
    + 'https://www.deutsche-boerse.com/dbg-en/media</p>');
  assert.equal(changed, 2);
  assert.deepEqual(retargetLinks('<p>x</p>', EN), { html: '<p>x</p>', changed: 0 });
});

test('showcaseHref: a link to a www index page (/ims/index) goes to its folder URL on the showcase (/ims/)', () => {
  const set = ['/dbg-de/maerkte-services/ims', '/dbg-de/maerkte-services/ims/index'];
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-de/maerkte-services/ims/index', set), '/dbg-de/maerkte-services/ims/');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-de/maerkte-services/ims/Index#top', set), '/dbg-de/maerkte-services/ims/#top');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-de/maerkte-services/ims', set), '/dbg-de/maerkte-services/ims', 'the page next to it');
});

// order 178: www has the annual reports 2019 and 2020 under a second address with a trailing
// hyphen (annual-report-2019-, linked from the AGM 2020 and 2021 pages); our page is stored under
// the address without it, as the importer names every page (sanitizePath), so the link goes there
test('showcaseHref: a www address with a trailing hyphen goes to our page stored without it', () => {
  const set = ['/dbg-en/investor-relations/financial-reports/annual-report-2019'];
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/investor-relations/financial-reports/annual-report-2019-', set), '/dbg-en/investor-relations/financial-reports/annual-report-2019');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/investor-relations/financial-reports/annual-report-2019-#x', set), '/dbg-en/investor-relations/financial-reports/annual-report-2019#x');
  assert.equal(showcaseHref('https://www.deutsche-boerse.com/dbg-en/investor-relations/financial-reports/annual-report-2018-', set), null, 'another page');
});
