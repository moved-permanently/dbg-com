import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageId } from '../tools/importer/transformers/eurex-cleanup.js';

test('imageId: the source id of a www.eurex.com blob image', () => {
  assert.equal(imageId('https://www.eurex.com/resource/blob/5615244/1670a5d09e30ce363eeea7176ff0b67e/data/Japanese-SSF-SSDF.jpg'), '5615244');
  assert.equal(imageId('/resource/blob/2263016/abc/data/x.png'), '2263016');
});

test('imageId: the source id of a www.eurex.com cropped image (/resource/image/<id>/<crop>/…)', () => {
  assert.equal(imageId('https://www.eurex.com/resource/image/2849812/landscape_ratio16x9/1920/1080/d6fe8efd0d01f92e4ddc6f00cac898f4/44B7116E2F6153DDF14184FEE9551F5F/20200422_TRF_why_thumbnail.png'), '2849812');
});

test('imageId: no id for other images', () => {
  assert.equal(imageId('https://content.da.live/moved-permanently/dbg-eurex/ex-en/media/eurex-asset-classes.png'), '');
  assert.equal(imageId('https://www.eurex.com/ex-en/markets'), '');
  assert.equal(imageId(''), '');
  assert.equal(imageId(undefined), '');
});
