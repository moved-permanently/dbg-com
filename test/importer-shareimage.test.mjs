import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareImage } from '../tools/importer/lib/shareimage.js';

// order 103: without an Image row, Edge Delivery took the first linked photo (a www URL) as the
// share image of three press releases; the importer now names the share image itself
const PAGE = 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/press-releases/x-5740718';

test('shareImage: www\'s own og:image wins', () => {
  assert.equal(shareImage({ og: 'https://www.deutsche-boerse.com/resource/og.jpg', links: ['https://www.deutsche-boerse.com/resource/blob/1/a/data/photo.jpg'], url: PAGE }), 'https://www.deutsche-boerse.com/resource/og.jpg');
});

test('shareImage: else the first photo the text links (the import copies it into DA media)', () => {
  assert.equal(shareImage({
    og: '',
    links: ['/dbg-en/media', 'mailto:press@deutsche-boerse.com', 'https://www.deutsche-boerse.com/resource/blob/5763506/657918de/data/maximilian-weissenrieder.jpg', 'https://www.deutsche-boerse.com/resource/blob/2/b/data/second.png'],
    url: PAGE,
  }), 'https://www.deutsche-boerse.com/resource/blob/5763506/657918de/data/maximilian-weissenrieder.jpg');
  assert.equal(shareImage({ links: ['../resource/x.JPEG?width=1200'], url: PAGE }), 'https://www.deutsche-boerse.com/dbg-en/media/news-stories/resource/x.JPEG?width=1200', 'relative, any case, with a query');
  assert.equal(shareImage({ links: ['https://www.deutsche-boerse.com/resource/x.webp', 'https://www.deutsche-boerse.com/a.gif'], url: PAGE }), 'https://www.deutsche-boerse.com/resource/x.webp');
});

test('shareImage: nothing when there is neither (Edge Delivery then takes the first image of the content)', () => {
  assert.equal(shareImage({ og: null, links: ['https://www.deutsche-boerse.com/report.pdf', '/dbg-en/x', '#top'], url: PAGE }), null);
  assert.equal(shareImage({ url: PAGE }), null);
});
