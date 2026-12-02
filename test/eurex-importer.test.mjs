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
  assert.equal(rewriteHref('/ex-en/data/trading-files/t7-entry-service-parameters'), 'https://www.eurex.com/ex-en/data/trading-files/t7-entry-service-parameters');
  assert.equal(rewriteHref('/ex-en/find/newsletter-subscription'), 'https://www.eurex.com/ex-en/find/newsletter-subscription');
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

test('order 2 pages are imported too: landing pages, FGBL, ODAX, News Center', () => {
  assert.equal(rewriteHref('/ex-en/trade'), '/ex-en/trade');
  assert.equal(rewriteHref('/ex-en/data'), '/ex-en/data');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/support'), '/ex-en/support');
  assert.equal(rewriteHref('/ex-en/find/news-center'), '/ex-en/find/news-center');
  assert.equal(
    rewriteHref('/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/Euro-Bund-Futures-137298'),
    '/ex-en/markets/int/long-term-interest-rates/fix/government-bonds/euro-bund-futures-137298',
  );
  assert.equal(rewriteHref('/ex-en/markets/idx/dax/DAX-Options-139884'), '/ex-en/markets/idx/dax/dax-options-139884');
  // Clear has no page under /ex-en/ (it redirects to the Eurex Clearing site)
  assert.equal(rewriteHref('/ex-en/clear'), 'https://www.eurex.com/ex-en/clear');
  // order 55: the News Center news and the Dividends overview are imported now
  assert.equal(rewriteHref('/ex-en/find/news-center/news'), '/ex-en/find/news-center/news');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/markets/did'), '/ex-en/markets/did');
});

test('the source search page is our /ex-en/find/search', () => {
  assert.equal(rewriteHref('/ex-en/search/2432!search'), '/ex-en/find/search');
  assert.equal(rewriteHref('https://www.eurex.com/ex-en/search/2432!search'), '/ex-en/find/search');
  assert.equal(rewriteHref('/ex-en/search/2432!search?query=dax'), 'https://www.eurex.com/ex-en/search/2432!search?query=dax');
});

test('a moved www.eurex.com page is linked at its current address', () => {
  assert.equal(
    rewriteHref('https://www.eurex.com/ex-en/rules-regs/eurex-rules-regulations/03.-Contract-Specifications-53644'),
    'https://www.eurex.com/ex-en/rules-regs/eurex-rules-regulations/03.-Contract-Specifications-4347288',
  );
});

test('outlineLevels: no heading more than one level below its parent, siblings stay siblings', async () => {
  const { outlineLevels } = await import('../tools/importer/transformers/eurex-cleanup.js');
  assert.deepEqual(outlineLevels([1, 3, 3, 2]), [1, 2, 2, 2]); // Trade: h1, two card h3s, teaser h2
  assert.deepEqual(outlineLevels([1, 3, 4, 3]), [1, 2, 3, 2]);
  assert.deepEqual(outlineLevels([1, 2, 3, 2, 3]), [1, 2, 3, 2, 3]); // already fine
  assert.deepEqual(outlineLevels([2, 2, 4]), [2, 2, 3]); // no h1: the first level is kept
  assert.deepEqual(outlineLevels([]), []);
});

test('order 28 pages are imported: markets overviews, trading pages, Find and Contact us', () => {
  [
    '/ex-en/markets/idx', '/ex-en/markets/idx/stx', '/ex-en/markets/int', '/ex-en/markets/equ',
    '/ex-en/markets/vol', '/ex-en/markets/fx', '/ex-en/trade/trading-hours', '/ex-en/trade/transaction-fees',
    '/ex-en/trade/trading-calendar/holiday-regulations', '/ex-en/trade/exchange-membership',
    '/ex-en/find', '/ex-en/find/contact-us',
  ].forEach((p) => assert.equal(rewriteHref(`https://www.eurex.com${p}`), p));
  // not imported: the newsletter form and the calendar app stay on www.eurex.com
  assert.equal(rewriteHref('/ex-en/find/newsletter-subscription'), 'https://www.eurex.com/ex-en/find/newsletter-subscription');
  assert.equal(rewriteHref('/ex-en/trade/trading-calendar'), 'https://www.eurex.com/ex-en/trade/trading-calendar');
});
