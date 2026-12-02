/* order 137: the Eurex EN/DE switch from the Eurex /language-map (columns de and en), as on the group */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { languageTargets, languagePair } from '../blocks/header/lang-switch.js';
import { pageLanguage } from '../scripts/lang.js';

const EUREX = 'main--dbg-eurex--moved-permanently.aem.page';
const ROWS = [
  { de: '/ex-de', en: '/ex-en' },
  { de: '/ex-de/maerkte', en: '/ex-en/markets' },
  { de: '/ex-de/maerkte/idx/dax/dax-futures-141170', en: 'https://eurex.goeslive.today/ex-en/markets/idx/dax/dax-futures-139902' },
  { de: '/ex-de/support', en: '' },
];

test('languageTargets on Eurex: the twin from the map, both ways', () => {
  assert.deepEqual(languageTargets(ROWS, '/ex-de/maerkte'), { de: '/ex-de/maerkte', en: '/ex-en/markets' });
  assert.deepEqual(languageTargets(ROWS, '/ex-en/markets/'), { de: '/ex-de/maerkte', en: '/ex-en/markets' });
  assert.deepEqual(languageTargets(ROWS, '/ex-en/markets/idx/dax/DAX-Futures-139902'), {
    de: '/ex-de/maerkte/idx/dax/dax-futures-141170', en: '/ex-en/markets/idx/dax/dax-futures-139902',
  });
  assert.deepEqual(languageTargets(ROWS, '/ex-en'), { de: '/ex-de', en: '/ex-en' });
});

test('languageTargets on Eurex: without a twin the other language goes to its Eurex home, never to the group', () => {
  assert.deepEqual(languageTargets(ROWS, '/ex-de/support'), { de: '/ex-de/support', en: '/ex-en' });
  assert.deepEqual(languageTargets(ROWS, '/ex-en/data/deutsche-boerse-mds'), { de: '/ex-de', en: '/ex-en/data/deutsche-boerse-mds' });
  assert.deepEqual(languageTargets([], '/ex-de/handel'), { de: '/ex-de/handel', en: '/ex-en' });
  assert.deepEqual(languageTargets(undefined, '/ex-en/trade'), { de: '/ex-de', en: '/ex-en/trade' });
});

test('languageTargets: a group row never pairs a Eurex page and a Eurex row never a group page', () => {
  const mixed = [{ de: '/dbg-de/media', en: '/ex-en/markets' }, { de: '/ex-de/maerkte', en: '/dbg-en/media' }];
  assert.deepEqual(languageTargets(mixed, '/ex-en/markets'), { de: '/ex-de', en: '/ex-en/markets' });
  assert.deepEqual(languageTargets(mixed, '/dbg-en/media'), { de: '/dbg-de', en: '/dbg-en/media' });
});

test('languagePair stays the group lookup the Worker shares (order 134): Eurex paths give null', () => {
  assert.equal(languagePair(ROWS, '/ex-de/maerkte'), null);
  assert.equal(languagePair(ROWS, '/ex-en/markets'), null);
  assert.deepEqual(languagePair([{ de: '/dbg-de/media', en: '/dbg-en/media' }], '/dbg-de/media'), { de: '/dbg-de/media', en: '/dbg-en/media' });
});

test('pageLanguage: /ex-de pages are German on the Eurex host, /ex-en English', () => {
  assert.equal(pageLanguage({ path: '/ex-de', hostname: EUREX }), 'de');
  assert.equal(pageLanguage({ path: '/ex-de/maerkte/idx/dax', hostname: EUREX }), 'de');
  assert.equal(pageLanguage({ path: '/ex-en/markets', hostname: EUREX }), 'en');
  assert.equal(pageLanguage({ path: '/', hostname: 'eurex.goeslive.today' }), 'en');
});
