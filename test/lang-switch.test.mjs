import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromePath } from '../scripts/lang.js';
import {
  normalizePath, indexPath, languageTargets, activeIndex,
} from '../blocks/header/lang-switch.js';

test('chromePath: nav and footer follow the page language folder; metadata wins', () => {
  assert.equal(chromePath('nav', { path: '/dbg-en' }), '/dbg-en/nav');
  assert.equal(chromePath('footer', { path: '/dbg-en/media/news-stories/press-releases/x-1' }), '/dbg-en/footer');
  assert.equal(chromePath('nav', { path: '/dbg-de/media' }), '/nav');
  assert.equal(chromePath('footer', { path: '/' }), '/footer');
  assert.equal(chromePath('nav', { path: '/ex-en/markets' }), '/nav', 'Eurex English keeps its own /nav');
  assert.equal(chromePath('nav', { path: '/ex-de/maerkte' }), '/ex-de/nav', 'Eurex German: /ex-de/nav (order 137)');
  assert.equal(chromePath('footer', { path: '/ex-de' }), '/ex-de/footer');
  assert.equal(chromePath('nav', { path: '/ex-dex' }), '/nav');
  assert.equal(chromePath('nav', { path: '/dbg-english' }), '/nav');
  assert.equal(chromePath('nav', { meta: '/fragments/nav-test', path: '/dbg-en' }), '/fragments/nav-test');
  assert.equal(chromePath('footer', { meta: 'https://main--dbg-com--moved-permanently.aem.page/dbg-en/footer', path: '/dbg-de' }), '/dbg-en/footer');
  assert.equal(chromePath('nav', {}), '/nav');
});

test('normalizePath: lowercase, no trailing slash, no .html, no query or hash', () => {
  assert.equal(normalizePath('/dbg-de/Media/'), '/dbg-de/media');
  assert.equal(normalizePath('/dbg-de.html?x=1#top'), '/dbg-de');
  assert.equal(normalizePath('https://deutsche-boerse.goeslive.today/dbg-en/about-us'), '/dbg-en/about-us');
  assert.equal(normalizePath(' /dbg-en '), '/dbg-en');
  assert.equal(normalizePath(''), '/');
});

const ROWS = [
  { de: '/dbg-de', en: '/dbg-en' },
  { de: '/dbg-de/media', en: '/dbg-en/media' },
  { de: '/dbg-de/ueber-uns/deutsche-boerse-group/25-jahre-ipo', en: 'https://deutsche-boerse.goeslive.today/dbg-en/about-us/deutsche-boerse-group/25db1' },
  { de: '/dbg-de/nur-deutsch', en: '' },
  { en: '/dbg-en/only-en' },
];

test('languageTargets: the counterpart from the sheet, both ways', () => {
  assert.deepEqual(languageTargets(ROWS, '/dbg-de/media'), { de: '/dbg-de/media', en: '/dbg-en/media' });
  assert.deepEqual(languageTargets(ROWS, '/dbg-en/media/'), { de: '/dbg-de/media', en: '/dbg-en/media' });
  assert.deepEqual(languageTargets(ROWS, '/dbg-en/about-us/deutsche-boerse-group/25db1'), {
    de: '/dbg-de/ueber-uns/deutsche-boerse-group/25-jahre-ipo', en: '/dbg-en/about-us/deutsche-boerse-group/25db1',
  });
  assert.deepEqual(languageTargets(ROWS, '/dbg-de'), { de: '/dbg-de', en: '/dbg-en' });
});

test('languageTargets: without a counterpart the other language goes to its homepage', () => {
  assert.deepEqual(languageTargets(ROWS, '/dbg-de/investor-relations/kontakt'), { de: '/dbg-de/investor-relations/kontakt', en: '/dbg-en' });
  assert.deepEqual(languageTargets(ROWS, '/dbg-de/nur-deutsch'), { de: '/dbg-de/nur-deutsch', en: '/dbg-en' });
  assert.deepEqual(languageTargets(ROWS, '/dbg-en/only-en'), { de: '/dbg-de', en: '/dbg-en/only-en' });
  assert.deepEqual(languageTargets([], '/dbg-en/x'), { de: '/dbg-de', en: '/dbg-en/x' });
  assert.deepEqual(languageTargets(undefined, '/dbg-de/x'), { de: '/dbg-de/x', en: '/dbg-en' });
});

test('languageTargets: pages outside the language folders get nothing (their links stay as authored)', () => {
  assert.equal(languageTargets(ROWS, '/migration-status/import-center'), null);
  assert.equal(languageTargets(ROWS, '/'), null);
});

test('activeIndex: the item of the page language is current', () => {
  assert.equal(activeIndex(['DE', 'EN'], 'de'), 0);
  assert.equal(activeIndex(['EN', 'DE'], 'de'), 1);
  assert.equal(activeIndex(['EN', 'DE'], 'en-GB'), 0);
  assert.equal(activeIndex([' de ', 'en'], 'en'), 1);
  assert.equal(activeIndex(['DE', 'EN'], 'fr'), 0, 'unknown language: the first stays current');
});

test('needsLanguageMap: pages in a language folder fetch /language-map (group and, since order 137, Eurex; status pages do not)', async () => {
  const { needsLanguageMap } = await import('../blocks/header/lang-switch.js');
  assert.equal(needsLanguageMap('/dbg-de'), true);
  assert.equal(needsLanguageMap('/dbg-de/media/'), true);
  assert.equal(needsLanguageMap('/dbg-en/search'), true);
  assert.equal(needsLanguageMap('/DBG-EN/About-Us.html'), true);
  assert.equal(needsLanguageMap('/ex-en'), true);
  assert.equal(needsLanguageMap('/ex-de/maerkte'), true);
  assert.equal(needsLanguageMap('/ex-english'), false);
  assert.equal(needsLanguageMap('/migration-status/import-center'), false);
  assert.equal(needsLanguageMap('/dbg-depot'), false);
  assert.equal(needsLanguageMap('/'), false);
  assert.equal(needsLanguageMap(undefined), false);
});

// a DA document named index (www's IMS "Index" page, /ims/index) is served at its folder, /ims/,
// next to the page /ims: the two must not be mixed up
const IMS = [
  { de: '/dbg-de/maerkte-services/ims/', en: '/dbg-en/markets-services/ims/' },
  { de: '/dbg-de/maerkte-services/ims', en: '/dbg-en/markets-services/ims' },
];

test('indexPath: the folder URL of an index page (/x/index, /x/), else null', () => {
  assert.equal(indexPath('/dbg-de/maerkte-services/ims/index'), '/dbg-de/maerkte-services/ims/');
  assert.equal(indexPath('/dbg-de/Maerkte-Services/IMS/'), '/dbg-de/maerkte-services/ims/');
  assert.equal(indexPath('https://deutsche-boerse.goeslive.today/dbg-en/markets-services/ims/index.html?x=1'), '/dbg-en/markets-services/ims/');
  assert.equal(indexPath('/dbg-de/maerkte-services/ims'), null);
  assert.equal(indexPath('/'), null);
  assert.equal(indexPath(''), null);
});

test('languageTargets: an index page (/ims/) and the page next to it (/ims) each get their own counterpart', () => {
  const index = { de: '/dbg-de/maerkte-services/ims/', en: '/dbg-en/markets-services/ims/' };
  assert.deepEqual(languageTargets(IMS, '/dbg-de/maerkte-services/ims/'), index);
  assert.deepEqual(languageTargets(IMS, '/dbg-en/markets-services/ims/index'), index);
  assert.deepEqual(languageTargets(IMS, '/dbg-de/maerkte-services/ims'), { de: '/dbg-de/maerkte-services/ims', en: '/dbg-en/markets-services/ims' }, 'the index row comes first, the page still finds its own');
  assert.deepEqual(languageTargets([IMS[1]], '/dbg-de/maerkte-services/ims/'), { de: '/dbg-de/maerkte-services/ims', en: '/dbg-en/markets-services/ims' }, 'no index row: a trailing slash as before');
});
