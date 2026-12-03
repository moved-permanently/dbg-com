import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref, contentLanguage, altLanguage } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';

// order 191: the next 30 editorial pages of the order 187 coverage: the Korean section (kr, the
// counterpart of the Taiwanese tc), six initiative archive pages, seven Derivatives Forum pages
test('rewriteHref: the pages of order 191 are ours', () => {
  ['/ex-en/find/kr', '/ex-en/find/kr/about-us', '/ex-en/find/kr/products/dax', '/ex-en/find/kr/exchange-membership/clearing-license/eurex-derivatives-clearing-license',
    '/ex-en/support/initiatives/archive/t7fx-platform', '/ex-en/support/initiatives/archive/release81',
    '/ex-en/find/forum/frankfurt2021', '/ex-en/find/forum/amsterdam-2022/sessions',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), p));
});

// the Korean section's text is Korean under /ex-en, like the Taiwanese one is Chinese: its main
// content and its pictures' words are ko-KR
test('contentLanguage and altLanguage: the Korean section is ko-KR', () => {
  assert.equal(contentLanguage('en', '/ex-en/find/kr'), 'ko-KR');
  assert.equal(contentLanguage('en', '/ex-en/find/kr/exchange-membership/trader-admission'), 'ko-KR');
  assert.equal(contentLanguage('en', '/ex-en/find/krx'), '');
  assert.equal(altLanguage('en', `${W}/ex-en/find/kr/products/msci`), 'ko-KR');
  assert.equal(contentLanguage('zh-CN', '/ex-en/find/tc/products/dax'), 'zh-TW');
});

// what the fetch showed is no page of ours: empty release shells, copies of release pages under
// their tabs' addresses, a test page, a download page
test('rewriteHref: the order 191 candidates that are no pages stay on www', () => {
  [
    '/ex-en/support/initiatives/archive/t7release70/t7-release-70',
    '/ex-en/support/initiatives/archive/release8/network-access',
    '/ex-en/support/initiatives/archive/release81/production',
    '/ex-en/support/initiatives/t7release15-0/gui-solutions',
    '/ex-en/find/forum/seo-test',
    '/ex-en/find/forum/frankfurt-2022/frankfurt-2022-media-kit',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), `${W}${p}`));
});
