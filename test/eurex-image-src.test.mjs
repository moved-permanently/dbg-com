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

test('imageSrc: other www.eurex.com images keep their address, with a filename the preview accepts', () => {
  assert.equal(
    imageSrc('https://www.eurex.com/resource/blob/1/abc/data/My Image (1).JPG'),
    'https://www.eurex.com/resource/blob/1/abc/data/My-Image-1.jpg',
  );
});

test('imageSrc: images of other hosts are left as they are', () => {
  assert.equal(imageSrc(`${DA}/eurex-asset-classes.png`), `${DA}/eurex-asset-classes.png`);
});
