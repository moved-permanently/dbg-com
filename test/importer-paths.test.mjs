import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizePath, localPath, mediaPath, blobId, mediaFolder,
} from '../tools/importer/lib/paths.js';

test('sanitizePath: lowercase, other characters to dashes, dashes collapsed, as the German import', () => {
  assert.equal(
    sanitizePath('/dbg-de/media/news-stories/media-releases/Eurex-Clearing-to-Become-the-World-s-First-Hybrid-CCP--5677976'),
    '/dbg-de/media/news-stories/media-releases/eurex-clearing-to-become-the-world-s-first-hybrid-ccp-5677976',
  );
  assert.equal(
    sanitizePath('/dbg-en/media/news-stories/press-releases/Deutsche-B-rse-Photography-Foundation-Prize-2027-shortlist-revealed-Hoda-Afshar-Lotus-L.-Kang-Sasha-Kurmaz-and-Salvatore-Vitale-5660848'),
    '/dbg-en/media/news-stories/press-releases/deutsche-b-rse-photography-foundation-prize-2027-shortlist-revealed-hoda-afshar-lotus-l-kang-sasha-kurmaz-and-salvatore-vitale-5660848',
  );
  assert.equal(sanitizePath('/dbg-en/'), '/dbg-en');
  assert.equal(sanitizePath('/dbg-en/about-us/deutsche-boerse-group/25db1.html'), '/dbg-en/about-us/deutsche-boerse-group/25db1');
  assert.equal(sanitizePath('/'), '/');
});

const SET = new Set(['/dbg-en', '/dbg-en/media', '/dbg-en/markets-services/ims']);

test('localPath: www links into the imported set become site paths, keeping hash; others none', () => {
  assert.equal(localPath('https://www.deutsche-boerse.com/dbg-en/media', SET), '/dbg-en/media');
  assert.equal(localPath('/dbg-en/markets-services/IMS', SET, 'https://www.deutsche-boerse.com/dbg-en'), '/dbg-en/markets-services/ims');
  assert.equal(localPath('https://deutsche-boerse.com/dbg-en/#top', SET), '/dbg-en#top');
  assert.equal(localPath('https://www.deutsche-boerse.com/dbg-en/careers', SET), null);
  assert.equal(localPath('https://www.eurex.com/dbg-en/media', SET), null);
  assert.equal(localPath('mailto:ir@deutsche-boerse.com', SET), null);
  assert.equal(localPath('not a url', SET), null);
});

test('blobId and mediaFolder', () => {
  assert.equal(blobId('https://www.deutsche-boerse.com/resource/blob/3772564/2782ef90ed8a9ab0e6e9d7b0ae9c8b82/data/looking-at-skyline.jpg'), '3772564');
  assert.equal(blobId('/resource/blob/124414/14bf/data/logo-dbg.png'), '124414');
  assert.equal(blobId('/resource/image/2611454/uncropped/346/0/9a52/0FDE/geschaeftsfelder-de.png'), '2611454');
  assert.equal(blobId('https://example.com/a.jpg'), null);
  assert.equal(mediaFolder('/dbg-en'), 'landing');
  assert.equal(mediaFolder('/dbg-en/media'), 'landing');
  assert.equal(mediaFolder('/dbg-en/media/news-stories/press-releases/x-1'), 'article');
  assert.equal(mediaFolder('/dbg-en/investor-relations/statistics'), 'static');
});

test('mediaPath: a known blob keeps its DA file; a new one gets <id>-<name> in the page folder', () => {
  const known = { 3772564: '/media-da/media/landing/3772564-looking-at-skyline.jpg' };
  assert.equal(
    mediaPath('https://www.deutsche-boerse.com/resource/blob/3772564/2782/data/looking-at-skyline.jpg', known, 'article'),
    '/media-da/media/landing/3772564-looking-at-skyline.jpg',
  );
  assert.equal(
    mediaPath('/resource/blob/5660850/abcd/data/Photography Prize 2027_EN.JPG?x=1', known, 'article'),
    '/media-da/media/article/5660850-photography-prize-2027-en.jpg',
  );
  assert.equal(mediaPath('https://charts3.equitystory.com/x.png', known, 'landing'), null);
});

test('localPath: a page named index (www IMS Index) is linked at its folder URL, where it is served', () => {
  const set = new Set(['/dbg-de/maerkte-services/ims', '/dbg-de/maerkte-services/ims/index']);
  assert.equal(localPath('https://www.deutsche-boerse.com/dbg-de/maerkte-services/ims/index', set), '/dbg-de/maerkte-services/ims/');
  assert.equal(localPath('/dbg-de/maerkte-services/ims/index#daten', set), '/dbg-de/maerkte-services/ims/#daten');
  assert.equal(localPath('https://www.deutsche-boerse.com/dbg-de/maerkte-services/ims', set), '/dbg-de/maerkte-services/ims');
});
