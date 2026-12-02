import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasOrderBook } from '../tools/importer/parsers/eurex-utils.js';

test('hasOrderBook: a www product page with the full order book fragment (FDAX, FBEU)', () => {
  assert.equal(hasOrderBook('<noscript><iframe src="/ex-en/markets/idx/dax/34642!fullOrderBook?rif=1" class="orderbookFullNoscript"></iframe></noscript>'), true);
  assert.equal(hasOrderBook('&lt;iframe src="/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/4663130!fullOrderBook?rif=1"&gt;'), true, 'noscript content as text');
});

test('hasOrderBook: an options page or any other page has none', () => {
  assert.equal(hasOrderBook('<div data-app="option-prices">loading...</div>'), false);
  assert.equal(hasOrderBook('<p>see the full order book on www</p>'), false);
  assert.equal(hasOrderBook(''), false);
  assert.equal(hasOrderBook(undefined), false);
});
