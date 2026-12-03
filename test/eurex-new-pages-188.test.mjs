import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref, contentLanguage } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';

// order 188: the 21 editorial pages of the order 187 coverage (Technology, Markets, Eurex Repo,
// News Center, the Taiwanese section, two German pages) are ours; www's mixed case becomes ours
test('rewriteHref: the editorial pages of order 188 are ours', () => {
  assert.equal(rewriteHref(`${W}/ex-en/technology/t7`), '/ex-en/technology/t7');
  assert.equal(rewriteHref(`${W}/ex-en/technology/co-location-services`), '/ex-en/technology/co-location-services');
  assert.equal(rewriteHref(`${W}/ex-en/markets/vol/vstoxx/Focus-Day`), '/ex-en/markets/vol/vstoxx/focus-day');
  assert.equal(rewriteHref(`${W}/ex-en/markets/eurex-repo/whitepaper`), '/ex-en/markets/eurex-repo/whitepaper');
  assert.equal(rewriteHref(`${W}/ex-en/find/tc`), '/ex-en/find/tc');
  assert.equal(rewriteHref(`${W}/ex-en/find/tc/exchange-membership/clearing-license/becoming-a-client`), '/ex-en/find/tc/exchange-membership/clearing-license/becoming-a-client');
  assert.equal(rewriteHref(`${W}/ex-de/maerkte/Eurex-Repo/Select-Invest`), '/ex-de/maerkte/eurex-repo/select-invest');
  assert.equal(rewriteHref(`${W}/ex-de/hilfe`), '/ex-de/hilfe');
});

// the Taiwanese landing page and its section get the zh-TW content language like the products
test('contentLanguage: the Taiwanese section of order 188 is zh-TW', () => {
  assert.equal(contentLanguage('en', '/ex-en/find/tc'), 'zh-TW');
  assert.equal(contentLanguage('en', '/ex-en/find/tc/exchange-membership/trader-admission'), 'zh-TW');
});

// what the fetch showed is no page of ours: forms (the EU Bond whitepaper is a gated download
// form: its form became a "Form on www.eurex.com" link), lists, download lists, an app, 404s
test('rewriteHref: the order 188 candidates that are no pages stay on www', () => {
  [
    '/ex-en/markets/idx/stx/euro-stoxx-50-derivatives/download-center-euro-stoxx-50',
    '/ex-en/markets/int/whitepaper-interest-rate-futures-2025',
    '/ex-en/markets/int/long-term-interest-rates/eu-bond-whitepaper-download',
    '/ex-en/markets/vol/vstoxx/vstoxx-podcast',
    '/ex-en/markets/int/credit-index-futures/indicative-us-closing-prices',
    '/ex-en/find/tc/events',
    '/ex-de/handel/production-newsboard/emergency-ticker',
  ].forEach((p) => assert.equal(rewriteHref(`${W}${p}`), `${W}${p}`));
});
