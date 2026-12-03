import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSrc, imageAlt } from '../tools/importer/transformers/eurex-cleanup.js';

const W = 'https://www.eurex.com';
const DA = 'https://content.da.live/moved-permanently/dbg-eurex/ex-en/media';
const blob = (id, name = 'x.png') => `${W}/resource/blob/${id}/0000/data/${name}`;

// order 197: the Readiness Videos tabs of T7 Releases 10.0 to 15.0 (they were a link to www; the
// re-import brings the videos): their 17 posters come from DA media
test('imageSrc: the Readiness Videos posters come from DA media', () => {
  assert.equal(imageSrc(blob(2617080, 'ETD_trading.jpg')), `${DA}/eurex-t7-release-10-0-etd-trading-video.jpg`);
  assert.equal(imageSrc(blob(3682670)), `${DA}/eurex-t7-release-12-0-focus-call-q-a.png`);
  assert.equal(imageSrc(blob(3935272)), `${DA}/eurex-t7-release-12-1-non-standard-options-volatility-strategies.png`);
  assert.equal(imageSrc(blob(4111786, 'FocusCall.jpg')), `${DA}/eurex-t7-release-13-0-focus-call.jpg`);
  assert.equal(imageSrc(blob(5558818, 'FocusCallQ-A.jpg')), `${DA}/eurex-t7-release-15-0-focus-call-q-a.jpg`);
});

// each poster is followed by its film's (MP4) link with the film's name: decorative
test('imageAlt: the Readiness Videos posters stay decorative', () => {
  assert.equal(imageAlt(blob(3682666), '', 'en'), '');
  assert.equal(imageAlt(blob(4790606), '', 'en'), '');
});
