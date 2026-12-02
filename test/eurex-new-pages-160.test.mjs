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

test('rewriteHref: T7 Release 14.0 gets a path without a dot (Edge Delivery would read ".0" as an extension)', () => {
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/support/initiatives/T7-Release-14.0'), '/ex-en/support/initiatives/t7-release-14-0');
});

test('rewriteHref: pages left out of order 160 stay on www (forms, result lists, the calendar app)', () => {
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/trade/trading-calendar'), 'https://www.eurex.com/ex-en/trade/trading-calendar');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/find/subscriptions'), 'https://www.eurex.com/ex-en/find/subscriptions');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/find/newsletter-subscription'), 'https://www.eurex.com/ex-en/find/newsletter-subscription');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/trade/production-newsboard'), 'https://www.eurex.com/ex-en/trade/production-newsboard');
});
