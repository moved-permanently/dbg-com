import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSrc } from '../tools/importer/transformers/eurex-cleanup.js';

const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';

test('imageSrc: a source image with a DA media copy comes from DA media', () => {
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/4745788/cd401c4864f95e3e92edbcc9bf7898cf/data/Beyond-the-Trade-EURO-STOXX-50-Options-picture.jpg'),
    `${DA}/eurex-beyond-the-trade-estx50-options.jpg`,
  );
  // the footer logo (written by the chrome importer)
  assert.equal(imageSrc('/resource/blob/2247108/a25ee6af305c091e9ed906c3be556895/data/DBG-logo.png'), `${DA}/eurex-dbg-logo.png`);
  // a cropped image
  assert.equal(
    imageSrc('https://www.eurex.com/resource/image/1950916/landscape_ratio16x9/1920/1080/x/y/20200422_TRF_part1_thumbnail.jpg'),
    `${DA}/eurex-20200422-trf-part1-thumbnail.jpg`,
  );
});

test('imageSrc: the images of the German Eurex pages come from DA media too (order 137)', () => {
  // the home's ESG teaser, a German diagram, and the largest PNG (4000 px wide at the source)
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/2244562/a9bf1bd17c65d40ea480113c2852d442/data/ESG-Hand.jpg'),
    `${DA}/eurex-esg-hand.jpg`,
  );
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/2259926/03bb61f391e08f73089da4f688d1bc98/data/W177_trading-phases_de.png'),
    `${DA}/eurex-w177-trading-phases-de.png`,
  );
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/3857988/ec47826ca3e3db1456c906f0d29cc88d/data/Subscription-Graphic-DE-Sign-up.png'),
    `${DA}/eurex-subscription-graphic-de-sign-up.png`,
  );
});

test('imageSrc: the two video pictures of Verlängerte Handelszeiten come from DA media (order 156)', () => {
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/1417102/154f5e14be9557292fbbd3fe7af1f325/data/20181211_thx-video-london.jpg'),
    `${DA}/eurex-20181211-thx-video-london.jpg`,
  );
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/1403920/f045847b5669a7da85ebf35c99f5bf47/data/20181116_eth-video.png'),
    `${DA}/eurex-20181116-eth-video.png`,
  );
});

test('imageSrc: the images of the order 160 pages come from DA media', () => {
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/4742334/1b460f2afb824d13d8cf5811b691839b/data/T7-14-0-Timeline.png'),
    `${DA}/eurex-t7-release-14-0-timeline.png`,
  );
  // a cropped image (SARON futures teaser)
  assert.equal(
    imageSrc('https://www.eurex.com/resource/image/2282832/landscape_ratio16x9/1920/1080/x/y/thumbnail_saron_futures.jpg'),
    `${DA}/eurex-saron-futures-thumbnail.jpg`,
  );
});

test('imageSrc: the images of the order 163 pages come from DA media', () => {
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/2262896/a8f4ce7a9ee11db534862f4535179ccd/data/W94_corporate-overview-DE.png'),
    `${DA}/eurex-w94-corporate-overview-de.png`,
  );
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/3712118/e5957ed66cb9520754c06308ceaa7041/data/NL_FTSE_Wales_2000x400.jpg'),
    `${DA}/eurex-ftse-wales-banner.jpg`,
  );
});

test('imageSrc: other www.eurex.com images keep their address, with a filename the preview accepts', () => {
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/1/abc/data/My Image (1).JPG'),
    'https://www.eurex.com/resource/blob/1/abc/data/My-Image-1.jpg',
  );
});

test('imageSrc: images of other hosts are left as they are', () => {
  assert.equal(imageSrc(`${DA}/eurex-asset-classes.png`), `${DA}/eurex-asset-classes.png`);
});
