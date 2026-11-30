import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteHref } from '../tools/importer/transformers/eurex-cleanup.js';

test('links to imported Eurex pages become their Edge Delivery path', () => {
  assert.equal(rewriteHref('/ex-en/'), '/ex-en');
  assert.equal(rewriteHref('/ex-en/markets/productSearch'), '/ex-en/markets/productsearch');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/markets/idx/dax/DAX-Futures-139902'), '/ex-en/markets/idx/dax/dax-futures-139902');
  assert.equal(rewriteHref('/ex-en/find/circulars#top'), '/ex-en/find/circulars#top');
});

test('links to pages that are not imported keep pointing at www.eurex.com', () => {
  assert.equal(rewriteHref('/ex-en/markets/int'), 'https://www.eurex.com/ex-en/markets/int');
  assert.equal(rewriteHref('/ex-en/find/circulars/1720!search?query=dax'), 'https://www.eurex.com/ex-en/find/circulars/1720!search?query=dax');
  assert.equal(rewriteHref('/ex-en/markets?x=1'), 'https://www.eurex.com/ex-en/markets?x=1');
});

test('other hosts, mail and anchors are left alone', () => {
  assert.equal(rewriteHref('https://www.eex.com/en/'), 'https://www.eex.com/en/');
  assert.equal(rewriteHref('mailto:a@eurex.com'), 'mailto:a@eurex.com');
  assert.equal(rewriteHref('#top'), '#top');
});
