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

test('image URLs get a filename the media pipeline accepts (the blob id is what counts)', async () => {
  const { safeImageUrl } = await import('../tools/importer/transformers/eurex-cleanup.js');
  assert.equal(
    safeImageUrl('https://www.eurex.com/resource/blob/4745788/cd40/data/Beyond%20the%20Trade:%20EURO%20STOXX%2050%20Options%20picture.jpg'),
    'https://www.eurex.com/resource/blob/4745788/cd40/data/Beyond-the-Trade-EURO-STOXX-50-Options-picture.jpg',
  );
  assert.equal(
    safeImageUrl('https://www.eurex.com/resource/blob/5617646/2809/data/Water%20visual%20(darker).png'),
    'https://www.eurex.com/resource/blob/5617646/2809/data/Water-visual-darker.png',
  );
  assert.equal(safeImageUrl('https://www.eurex.com/resource/blob/1/2/data/plain_name-1.png'), 'https://www.eurex.com/resource/blob/1/2/data/plain_name-1.png');
  assert.equal(safeImageUrl('https://other.example/a b.png'), 'https://other.example/a b.png');
});
