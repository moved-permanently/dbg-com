import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref } from '../tools/importer/transformers/eurex-cleanup.js';

// order 160: 30 www pages our live pages linked to are imported; links to them lead to ours
test('rewriteHref: the new pages of order 160 are ours', () => {
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/trade/trading-calendar/simulation-calendar'), '/ex-en/trade/trading-calendar/simulation-calendar');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/markets/eurex-repo/gc-repo'), '/ex-en/markets/eurex-repo/gc-repo');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/support/initiatives/t7release15-0#scope'), '/ex-en/support/initiatives/t7release15-0#scope');
  assert.equal(rewriteHref('/ex-en/markets/int/long-term-interest-rates/fix/'), '/ex-en/markets/int/long-term-interest-rates/fix');
});

// www removed T7 Release 14.0 (order 201): a link to it goes to its parent, as our /redirects row
test('rewriteHref: T7 Release 14.0, removed on www, goes to its parent', () => {
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/support/initiatives/T7-Release-14.0'), '/ex-en/support/initiatives');
});

test('rewriteHref: pages left out of order 160 stay on www (forms, result lists, the calendar app)', () => {
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/trade/trading-calendar'), 'https://www.eurex.com/ex-en/trade/trading-calendar');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/find/subscriptions'), 'https://www.eurex.com/ex-en/find/subscriptions');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/find/newsletter-subscription'), 'https://www.eurex.com/ex-en/find/newsletter-subscription');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/trade/production-newsboard'), 'https://www.eurex.com/ex-en/trade/production-newsboard');
});
